-- ============================================================
-- VisionOCR Hub — Шаг 1: База и пользователь
-- Подключитесь к базе "postgres" в pgAdmin (Query Tool)
-- и выполните этот скрипт (F5)
-- ============================================================

-- Создать базу данных
CREATE DATABASE vision_db;

-- Создать пользователя для приложения
CREATE USER admin WITH PASSWORD 'password';

-- Выдать права на базу
GRANT ALL PRIVILEGES ON DATABASE vision_db TO admin;

-- Подключение к базе (postgresql://admin:password@localhost:5432/vision_db)
