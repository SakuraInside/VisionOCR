-- Сброс пароля admin на 123456 и установка логина admin
-- Выполните в pgAdmin (подключитесь к vision_db → Query Tool → F5)

-- Вариант 1: пользователь с почтой lera.bukharina.03@mail.ru есть — ставим admin, логин и пароль
UPDATE users 
SET password_hash = '$2b$10$TbpFFF/sNeMwM5FSP3MauupBib12vESdUpiS0gNtpzEkdN8YU3t3a', username = 'admin', admin = true
WHERE LOWER(email) = 'lera.bukharina.03@mail.ru';

-- Вариант 2: пользователь admin уже существует — обновляем пароль
UPDATE users 
SET password_hash = '$2b$10$TbpFFF/sNeMwM5FSP3MauupBib12vESdUpiS0gNtpzEkdN8YU3t3a'
WHERE username = 'admin';

-- Вариант 3: никого нет — создаём
INSERT INTO users (username, email, password_hash)
SELECT 'admin', 'lera.bukharina.03@mail.ru', '$2b$10$TbpFFF/sNeMwM5FSP3MauupBib12vESdUpiS0gNtpzEkdN8YU3t3a'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'admin' OR LOWER(email) = 'lera.bukharina.03@mail.ru');
