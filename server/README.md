# VisionOCR API Server

This is the backend API server for VisionOCR that provides PostgreSQL database integration.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file based on `.env.example`:
```bash
cp .env.example .env
```

3. Configure your PostgreSQL connection in `.env`:
```
DATABASE_URL=postgresql://username:password@localhost:5432/database_name
PORT=3001
```

4. Make sure PostgreSQL is running and the database exists.

5. Start the server:
```bash
npm start
```

For development with auto-restart:
```bash
npm run dev
```

## API Endpoints

### Auth (регистрация и логин)
- `POST /api/auth/register` - Регистрация (body: `{ email, password }`)
- `POST /api/auth/login` - Вход (body: `{ email, password }`)

### OCR
- `GET /api/health` - Check server and database health
- `POST /api/ocr-results` - Save OCR result
- `GET /api/ocr-results` - Get OCR results (query param: limit)
- `DELETE /api/ocr-results/:id` - Delete OCR result by ID
- `GET /api/export/sql` - Export all data as SQL dump

## Database Schema

См. `schema.sql` для полной схемы. Сервер автоматически создаёт таблицы при подключении.

### users (регистрация/логин)
```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### ocr_results
```sql
CREATE TABLE ocr_results (
    id UUID PRIMARY KEY,
    timestamp TEXT,
    detected_text TEXT,
    object_description TEXT,
    confidence DOUBLE PRECISION,
    image_url TEXT,
    bounding_box JSONB
);
```