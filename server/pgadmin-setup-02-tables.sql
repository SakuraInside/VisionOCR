-- ============================================================
-- VisionOCR Hub — Шаг 2: Таблицы для регистрации пользователей
-- Подключитесь к базе "vision_db" в pgAdmin (Query Tool)
-- и выполните этот скрипт (F5)
-- ============================================================

-- Расширение для генерации UUID
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Таблица пользователей (логин, email, пароль)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(100) NOT NULL UNIQUE,
  email VARCHAR(255) UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Миграция: добавить колонки, если таблица создана по старой схеме
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'username') THEN
    ALTER TABLE users ADD COLUMN username VARCHAR(100) UNIQUE;
    UPDATE users SET username = 'user_' || REPLACE(id::text, '-', '') WHERE username IS NULL;
    ALTER TABLE users ALTER COLUMN username SET NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email') THEN
    ALTER TABLE users ADD COLUMN email VARCHAR(255) UNIQUE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Таблица кодов восстановления пароля
CREATE TABLE IF NOT EXISTS password_resets (
  email VARCHAR(255) PRIMARY KEY,
  code VARCHAR(10) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

-- Таблица результатов OCR
CREATE TABLE IF NOT EXISTS ocr_results (
  id UUID PRIMARY KEY,
  user_id UUID,
  timestamp TEXT,
  detected_text TEXT,
  object_description TEXT,
  confidence DOUBLE PRECISION,
  image_url TEXT,
  bounding_box JSONB,
  image_width INTEGER,
  image_height INTEGER
);

-- Миграция: добавить user_id, если таблица создана по старой схеме
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ocr_results' AND column_name = 'user_id') THEN
    ALTER TABLE ocr_results ADD COLUMN user_id UUID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ocr_results' AND column_name = 'image_width') THEN
    ALTER TABLE ocr_results ADD COLUMN image_width INTEGER;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ocr_results' AND column_name = 'image_height') THEN
    ALTER TABLE ocr_results ADD COLUMN image_height INTEGER;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ocr_results_user_id ON ocr_results(user_id);

-- Создать пользователя admin, если не существует (нужны права суперпользователя)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin') THEN
    CREATE USER admin WITH PASSWORD 'password';
  END IF;
END $$;

-- Выдать права пользователю admin на схему public (PostgreSQL 15+)
GRANT ALL ON SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO admin;
