/**
 * Создание пользователя admin с полными правами
 * Запуск: node server/create-admin-user.js
 * 
 * Создаёт пользователя:
 *   Логин: admin
 *   Почта: lera.bukharina.03@mail.ru
 *   Пароль: 123456
 */

const { Client } = require('pg');
const bcrypt = require('bcrypt');

const SALT_ROUNDS = 10;
const CONNECTION_STRING = process.env.DATABASE_URL || 'postgresql://admin:password@localhost:5432/vision_db';

const ADMIN_USER = {
  username: 'admin',
  email: 'lera.bukharina.03@mail.ru',
  password: '123456',
};

async function createAdminUser() {
  const client = new Client({ connectionString: CONNECTION_STRING });

  try {
    console.log('Подключение к базе данных...');
    await client.connect();

    try {
      await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin BOOLEAN DEFAULT FALSE');
    } catch (_) {
      /* Игнорируем — колонка может уже существовать или нет прав. Fallback в логине по почте. */
    }

    const existing = await client.query(
      "SELECT id FROM users WHERE username = $1 OR LOWER(email) = $2",
      [ADMIN_USER.username, ADMIN_USER.email.toLowerCase()]
    );

    if (existing.rows.length > 0) {
      console.log('Пользователь admin уже существует. Обновляю пароль и логин...');
      const passwordHash = await bcrypt.hash(ADMIN_USER.password, SALT_ROUNDS);
      try {
        await client.query(
          'UPDATE users SET password_hash = $1, email = $2, username = $3, admin = true WHERE username = $3 OR LOWER(email) = $4',
          [passwordHash, ADMIN_USER.email.toLowerCase(), ADMIN_USER.username, ADMIN_USER.email.toLowerCase()]
        );
      } catch (e) {
        if (e.message?.includes('admin') && (e.message?.includes('не существует') || e.message?.includes('does not exist'))) {
          await client.query(
            'UPDATE users SET password_hash = $1, email = $2, username = $3 WHERE username = $3 OR LOWER(email) = $4',
            [passwordHash, ADMIN_USER.email.toLowerCase(), ADMIN_USER.username, ADMIN_USER.email.toLowerCase()]
          );
        } else throw e;
      }
      console.log('Пароль и логин обновлены.');
    } else {
      const passwordHash = await bcrypt.hash(ADMIN_USER.password, SALT_ROUNDS);
      await client.query(
        `INSERT INTO users (username, email, password_hash, admin) VALUES ($1, $2, $3, true)`,
        [ADMIN_USER.username, ADMIN_USER.email.toLowerCase(), passwordHash]
      );
      console.log('Пользователь admin создан.');
    }

    console.log('\nДанные для входа:');
    console.log('  Логин:  ', ADMIN_USER.username);
    console.log('  Почта:  ', ADMIN_USER.email);
    console.log('  Пароль: ', ADMIN_USER.password);
    console.log('\nГотово.');

  } catch (error) {
    console.error('Ошибка:', error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

createAdminUser();
