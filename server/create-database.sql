-- VisionOCR Hub: создание базы данных и пользователя
-- Выполните от имени суперпользователя (postgres)

-- 1. Создать базу данных
CREATE DATABASE vision_db;

-- 2. Подключитесь к vision_db и выполните оставшиеся команды
-- (в psql: \c vision_db)

-- 3. Создать пользователя
CREATE USER admin WITH PASSWORD 'password';

-- 4. Выдать права на базу
GRANT ALL PRIVILEGES ON DATABASE vision_db TO admin;

-- 5. Подключиться к vision_db и выдать права на схему (PostgreSQL 15+)
\c vision_db
GRANT ALL ON SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO admin;
