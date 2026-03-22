-- VisionOCR Hub: создать пользователя admin
-- Подключитесь к базе "vision_db" в pgAdmin и выполните (F5)
--
-- Логин: admin
-- Email: lera.bukharina.03@mail.ru
-- Пароль: 123456

INSERT INTO users (username, email, password_hash)
VALUES (
  'admin',
  'lera.bukharina.03@mail.ru',
  '$2b$10$pHrdCJA8qR.C9zSvxIfQoe7mudE0SizlCQHf3CBde67A5SO2Ejkbm'
)
ON CONFLICT (username) DO UPDATE SET
  email = EXCLUDED.email,
  password_hash = EXCLUDED.password_hash;
