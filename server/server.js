const express = require('express');
const { Client } = require('pg');
const cors = require('cors');
const bcrypt = require('bcrypt');
require('dotenv').config();

const SALT_ROUNDS = 10;

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// PostgreSQL connection
let dbClient = null;

async function connectToDatabase(connectionString) {
  try {
    if (dbClient) {
      try { await dbClient.end(); } catch (_) {}
      dbClient = null;
    }

    const client = new Client({ connectionString });
    await client.connect();

    await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ocr_results (
        id UUID PRIMARY KEY,
        user_id UUID,
        timestamp TEXT,
        detected_text TEXT,
        object_description TEXT,
        confidence DOUBLE PRECISION,
        image_url TEXT,
        bounding_box JSONB
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ocr_results_user_id ON ocr_results(user_id)`);
    try {
      await client.query(`ALTER TABLE ocr_results ADD COLUMN IF NOT EXISTS user_id UUID`);
    } catch (_) {}

    dbClient = client;
    console.log('PostgreSQL connected');
    return { success: true };
  } catch (error) {
    dbClient = null;
    console.error('Database connection failed:', error.message);
    return { success: false, error: error.message || String(error) };
  }
}

function parseConnectionString(connectionString) {
  try {
    // Remove postgresql:// prefix and parse
    const url = connectionString.replace('postgresql://', 'http://');
    const parsedUrl = new URL(url);
    return {
      host: parsedUrl.hostname,
      port: parsedUrl.port || 5432,
      database: parsedUrl.pathname.slice(1) || 'vision_db',
      user: parsedUrl.username,
      password: parsedUrl.password,
      ssl: false
    };
  } catch (error) {
    throw new Error('Invalid connection string format');
  }
}

// Configure database from client (for Electron / Settings)
app.post('/api/configure', async (req, res) => {
  try {
    const { connectionString } = req.body;
    if (!connectionString || typeof connectionString !== 'string') {
      return res.status(400).json({ success: false, error: 'connectionString required' });
    }
    const result = await connectToDatabase(connectionString.trim());
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// --- Auth Routes (регистрация и логин) ---

app.post('/api/auth/register', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const emailTrimmed = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existingUser = await dbClient.query(
      'SELECT id FROM users WHERE email = $1',
      [emailTrimmed]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'User with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const result = await dbClient.query(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at`,
      [emailTrimmed, passwordHash]
    );

    const user = result.rows[0];
    res.status(201).json({
      message: 'User registered successfully',
      user: { id: user.id, email: user.email, createdAt: user.created_at }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const emailTrimmed = String(email).trim().toLowerCase();

    const result = await dbClient.query(
      'SELECT id, email, password_hash FROM users WHERE email = $1',
      [emailTrimmed]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);

    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    res.json({
      message: 'Login successful',
      user: { id: user.id, email: user.email }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Failed to login' });
  }
});

// --- Routes ---
app.get('/api/health', async (req, res) => {
  try {
    const health = {
      status: 'OK',
      server: 'running',
      database: 'unknown',
      timestamp: new Date().toISOString()
    };

    if (!dbClient) {
      health.database = 'not_configured';
      health.status = 'WARNING';
      return res.status(503).json(health);
    }

    // Test database connection
    await dbClient.query('SELECT 1');
    health.database = 'connected';

    // Get database info
    try {
      const dbInfo = await dbClient.query('SELECT version(), current_database(), current_user');
      health.database_version = dbInfo.rows[0].version.split(' ')[0] + ' ' + dbInfo.rows[0].version.split(' ')[1];
      health.database_name = dbInfo.rows[0].current_database;
      health.database_user = dbInfo.rows[0].current_user;
    } catch (dbError) {
      // Ignore database info errors
    }

    res.json(health);
  } catch (error) {
    res.status(503).json({
      status: 'ERROR',
      server: 'running',
      database: 'connection_failed',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Status endpoint with detailed diagnostics
app.get('/api/status', async (req, res) => {
  const status = {
    server: {
      status: 'running',
      port: PORT,
      uptime: process.uptime(),
      memory: process.memoryUsage()
    },
    database: {
      status: dbClient ? 'connected' : 'disconnected',
      connection_string: process.env.DATABASE_URL ? 'configured' : 'default'
    },
    ocr: {
      engine: 'Tesseract.js',
      languages: 'rus+eng',
      status: 'ready'
    },
    timestamp: new Date().toISOString()
  };

  // Test database if connected
  if (dbClient) {
    try {
      const result = await dbClient.query('SELECT COUNT(*) as count FROM ocr_results');
      status.database.records_count = parseInt(result.rows[0].count);
    } catch (error) {
      status.database.error = error.message;
    }
  }

  res.json(status);
});

app.post('/api/ocr-results', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const {
      id,
      user_id,
      timestamp,
      detected_text,
      object_description,
      confidence,
      image_url,
      bounding_box
    } = req.body;

    const query = `
      INSERT INTO ocr_results (id, user_id, timestamp, detected_text, object_description, confidence, image_url, bounding_box)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;

    const values = [
      id,
      user_id || null,
      timestamp,
      detected_text,
      object_description,
      confidence,
      image_url,
      bounding_box ? JSON.parse(bounding_box) : null
    ];

    await dbClient.query(query, values);
    res.status(201).json({ message: 'OCR result saved successfully' });
  } catch (error) {
    console.error('Error saving OCR result:', error);
    res.status(500).json({ error: 'Failed to save OCR result' });
  }
});

app.get('/api/ocr-results', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const limit = parseInt(req.query.limit) || 100;
    const userId = req.query.userId ? String(req.query.userId) : null;

    let query = 'SELECT * FROM ocr_results';
    const values = [];
    if (userId) {
      values.push(userId);
      query += ` WHERE user_id = $${values.length}`;
    }
    values.push(limit);
    query += ` ORDER BY timestamp DESC LIMIT $${values.length}`;

    const result = await dbClient.query(query, values);

    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching OCR results:', error);
    res.status(500).json({ error: 'Failed to fetch OCR results' });
  }
});

app.delete('/api/ocr-results/:id', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { id } = req.params;
    const userId = req.query.userId ? String(req.query.userId) : null;

    if (userId) {
      const query = 'DELETE FROM ocr_results WHERE id = $1 AND user_id = $2';
      const result = await dbClient.query(query, [id, userId]);
      if (result.rowCount === 0) {
        return res.status(404).json({ error: 'Not found' });
      }
    } else {
      const query = 'DELETE FROM ocr_results WHERE id = $1';
      const result = await dbClient.query(query, [id]);
      if (result.rowCount === 0) {
        return res.status(404).json({ error: 'Not found' });
      }
    }

    res.json({ message: 'OCR result deleted successfully' });
  } catch (error) {
    console.error('Error deleting OCR result:', error);
    res.status(500).json({ error: 'Failed to delete OCR result' });
  }
});

app.get('/api/export/sql', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const userId = req.query.userId ? String(req.query.userId) : null;
    const result = userId
      ? await dbClient.query('SELECT * FROM ocr_results WHERE user_id = $1 ORDER BY timestamp DESC', [userId])
      : await dbClient.query('SELECT * FROM ocr_results ORDER BY timestamp DESC');
    const rows = result.rows;

    let sql = `-- VisionOCR Hub Database Export\n`;
    sql += `-- Generated on: ${new Date().toISOString()}\n\n`;
    sql += `CREATE TABLE IF NOT EXISTS ocr_results (\n`;
    sql += `    id UUID PRIMARY KEY,\n`;
    sql += `    user_id UUID,\n`;
    sql += `    timestamp TEXT,\n`;
    sql += `    detected_text TEXT,\n`;
    sql += `    object_description TEXT,\n`;
    sql += `    confidence DOUBLE PRECISION,\n`;
    sql += `    image_url TEXT,\n`;
    sql += `    bounding_box JSONB\n`;
    sql += `);\n\n`;

    rows.forEach(row => {
      const escapedText = (row.detected_text || '').replace(/'/g, "''");
      const escapedDesc = (row.object_description || '').replace(/'/g, "''");
      const escapedImageUrl = (row.image_url || '').replace(/'/g, "''");
      const boundingBoxJson = row.bounding_box ? `'${JSON.stringify(row.bounding_box)}'` : 'NULL';
      const userIdSql = row.user_id ? `'${row.user_id}'` : 'NULL';

      sql += `INSERT INTO ocr_results (id, user_id, timestamp, detected_text, object_description, confidence, image_url, bounding_box) VALUES (\n`;
      sql += `    '${row.id}',\n`;
      sql += `    ${userIdSql},\n`;
      sql += `    '${row.timestamp}',\n`;
      sql += `    '${escapedText}',\n`;
      sql += `    '${escapedDesc}',\n`;
      sql += `    ${row.confidence},\n`;
      sql += `    '${escapedImageUrl}',\n`;
      sql += `    ${boundingBoxJson}\n`;
      sql += `);\n`;
    });

    res.setHeader('Content-Type', 'text/sql');
    res.setHeader('Content-Disposition', `attachment; filename="vision_vault_dump_${new Date().getTime()}.sql"`);
    res.send(sql);
  } catch (error) {
    console.error('Error exporting database:', error);
    res.status(500).json({ error: 'Failed to export database' });
  }
});

function startServer(port = PORT) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1', () => {
      console.log(`VisionOCR API on port ${port}`);
      resolve(server);
    }).on('error', reject);
  });
}

if (require.main === module) {
  const connStr = process.env.DATABASE_URL || 'postgresql://admin:password@localhost:5432/vision_db';
  connectToDatabase(connStr).finally(() => startServer());
}

module.exports = { app, startServer, connectToDatabase };
