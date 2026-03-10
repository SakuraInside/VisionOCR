const { Client } = require('pg');
require('dotenv').config();

async function createDatabase() {
  // Подключаемся к postgres базе (системной), чтобы создать нашу базу
  const systemClient = new Client({
    user: 'postgres',
    password: 'postgre',
    host: 'localhost',
    port: 5432,
    database: 'postgres' // системная база
  });

  try {
    console.log('Подключаемся к PostgreSQL...');
    await systemClient.connect();

    console.log('Проверяем, существует ли база vision_db...');
    const result = await systemClient.query(
      "SELECT datname FROM pg_database WHERE datname = 'vision_db'"
    );

    if (result.rows.length === 0) {
      console.log('Создаём базу данных vision_db...');
      await systemClient.query('CREATE DATABASE vision_db');
      console.log('✅ База данных vision_db создана успешно!');
    } else {
      console.log('✅ База данных vision_db уже существует');
    }

    // Теперь подключаемся к нашей базе и создаём расширение
    await systemClient.end();

    const dbClient = new Client({
      user: 'postgres',
      password: 'postgre',
      host: 'localhost',
      port: 5432,
      database: 'vision_db'
    });

    console.log('Подключаемся к vision_db и создаём расширение pgcrypto...');
    await dbClient.connect();

    await dbClient.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    console.log('✅ Расширение pgcrypto создано');

    await dbClient.end();
    console.log('🎉 Всё готово! Теперь можешь запускать сервер: npm start');

  } catch (error) {
    console.error('❌ Ошибка:', error.message);
    console.log('\n💡 Возможные решения:');
    console.log('1. Убедись, что PostgreSQL запущен');
    console.log('2. Проверь пароль в .env файле (сейчас: postgre)');
    console.log('3. Попробуй другой пароль или имя пользователя');
  }
}

createDatabase();