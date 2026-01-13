const express = require('express');
const { Client } = require('pg');
const cors = require('cors');
require('dotenv').config();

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
      await dbClient.end();
    }

    dbClient = new Client({ connectionString });
    await dbClient.connect();

    // Create table if not exists
    await dbClient.query(`
      CREATE TABLE IF NOT EXISTS ocr_results (
        id UUID PRIMARY KEY,
        timestamp TEXT,
        detected_text TEXT,
        object_description TEXT,
        confidence DOUBLE PRECISION,
        image_url TEXT,
        bounding_box JSONB
      )
    `);

    console.log('Connected to PostgreSQL database');
    return true;
  } catch (error) {
    console.error('Database connection failed:', error);
    return false;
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

// Routes
app.get('/api/health', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ status: 'Database not configured' });
    }

    await dbClient.query('SELECT 1');
    res.json({ status: 'OK', database: 'connected' });
  } catch (error) {
    res.status(503).json({ status: 'Database connection failed', error: error.message });
  }
});

app.post('/api/ocr-results', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const {
      id,
      timestamp,
      detected_text,
      object_description,
      confidence,
      image_url,
      bounding_box
    } = req.body;

    const query = `
      INSERT INTO ocr_results (id, timestamp, detected_text, object_description, confidence, image_url, bounding_box)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `;

    const values = [
      id,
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
    const query = 'SELECT * FROM ocr_results ORDER BY timestamp DESC LIMIT $1';
    const result = await dbClient.query(query, [limit]);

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
    const query = 'DELETE FROM ocr_results WHERE id = $1';
    await dbClient.query(query, [id]);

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

    const result = await dbClient.query('SELECT * FROM ocr_results ORDER BY timestamp DESC');
    const rows = result.rows;

    let sql = `-- VisionOCR Hub Database Export\n`;
    sql += `-- Generated on: ${new Date().toISOString()}\n\n`;
    sql += `CREATE TABLE IF NOT EXISTS ocr_results (\n`;
    sql += `    id UUID PRIMARY KEY,\n`;
    sql += `    timestamp TEXT,\n`;
    sql += `    detected_text TEXT,\n`;
    sql += `    object_description TEXT,\n`;
    sql += `    confidence DOUBLE PRECISION,\n`;
    sql += `    image_url TEXT,\n`;
    sql += `    bounding_box JSONB\n`;
    sql += `);\n\n`;

    rows.forEach(row => {
      const escapedText = row.detected_text.replace(/'/g, "''");
      const escapedDesc = row.object_description.replace(/'/g, "''");
      const escapedImageUrl = row.image_url.replace(/'/g, "''");
      const boundingBoxJson = row.bounding_box ? `'${JSON.stringify(row.bounding_box)}'` : 'NULL';

      sql += `INSERT INTO ocr_results (id, timestamp, detected_text, object_description, confidence, image_url, bounding_box) VALUES (\n`;
      sql += `    '${row.id}',\n`;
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

// Connect to database on startup if DATABASE_URL is provided
if (process.env.DATABASE_URL) {
  connectToDatabase(process.env.DATABASE_URL);
}

app.listen(PORT, () => {
  console.log(`VisionOCR API server running on port ${PORT}`);
  if (process.env.DATABASE_URL) {
    console.log('Database connection configured');
  } else {
    console.log('No DATABASE_URL provided. Configure database through the client app.');
  }
});