const axios = require('axios');

async function testAPI() {
  try {
    console.log('🧪 Тестируем API...');

    // Test health endpoint
    const healthResponse = await axios.get('http://localhost:3001/api/health');
    console.log('✅ Health endpoint:', healthResponse.data);

    // Test registration (use unique email)
    const testEmail = `test${Date.now()}@example.com`;
    console.log(`\n📝 Тестируем регистрацию (${testEmail})...`);
    const registerResponse = await axios.post('http://localhost:3001/api/auth/register', {
      email: testEmail,
      password: 'test123'
    });
    console.log('✅ Регистрация успешна:', registerResponse.data);

    // Test login
    console.log('\n🔐 Тестируем вход...');
    const loginResponse = await axios.post('http://localhost:3001/api/auth/login', {
      email: testEmail,
      password: 'test123'
    });
    console.log('✅ Вход успешен:', loginResponse.data);

    const userId = loginResponse.data.user.id;
    console.log('👤 User ID:', userId);

    // Test OCR save (without image, just for demo)
    console.log('\n💾 Тестируем сохранение OCR результата...');
    const crypto = require('crypto');
    const ocrResponse = await axios.post('http://localhost:3001/api/ocr-results', {
      id: crypto.randomUUID(),
      user_id: userId,
      timestamp: new Date().toISOString(),
      detected_text: 'Тестовый текст',
      object_description: 'Тестовое описание',
      confidence: 0.95,
      image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChAI9jU77yQAAAABJRU5ErkJggg==',
      bounding_box: null
    });
    console.log('✅ OCR результат сохранён:', ocrResponse.status);

    // Test get results
    console.log('\n📊 Тестируем получение результатов...');
    const resultsResponse = await axios.get(`http://localhost:3001/api/ocr-results?userId=${userId}`);
    console.log('✅ Получено результатов:', resultsResponse.data.length);

    console.log('\n🎉 Все тесты пройдены успешно!');

  } catch (error) {
    console.error('❌ Ошибка при тестировании:', error.response?.data || error.message);
  }
}

testAPI();