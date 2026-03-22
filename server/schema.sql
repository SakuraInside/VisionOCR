-- VisionOCR Database Schema
-- PostgreSQL

-- Таблица пользователей (регистрация и логин по email/паролю)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Индекс для быстрого поиска по email при логине
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Таблица результатов OCR (существующая)
CREATE TABLE IF NOT EXISTS ocr_results (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  timestamp TEXT,
  detected_text TEXT,
  object_description TEXT,
  confidence DOUBLE PRECISION,
  image_url TEXT,
  bounding_box JSONB,
  image_width INTEGER,
  image_height INTEGER
);

CREATE INDEX IF NOT EXISTS idx_ocr_results_user_id ON ocr_results(user_id);
