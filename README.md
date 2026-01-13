# VisionOCR Hub

Система промышленного уровня для распознавания символов на объектах, расположенных произвольным образом. Проект объединяет возможности локального OCR (Tesseract.js) с гибким управлением видеопотоками и поддержкой PostgreSQL базы данных.

## 🚀 Что сделано в проекте

- **Локальное распознавание (OCR)**: Интеграция с Tesseract.js для обнаружения текста, серийных номеров и маркировок без зависимостей от внешних API.
- **Гибкое управление камерами**:
    - Поддержка **нескольких USB-камер** с возможностью переключения между ними.
    - Поддержка **IP-камер** через ввод прямого URL (MJPEG/HTTP).
- **Визуальный фидбек**:
    - Динамические рамки (Bounding Boxes) поверх видео в реальном времени.
    - Всплывающее окно (Modal) для детального просмотра снимка с наложенным текстом.
- **Автоматизация**: Режим автоматического снимка и распознавания с настраиваемым интервалом.
- **Фильтрация**: Исключение системных строк из результатов распознавания.
- **Хранение и экспорт**:
    - **PostgreSQL интеграция** с автоматической синхронизацией данных.
    - Локальная база данных (History Log) с fallback на localStorage.
    - Экспорт всей истории в формате **SQL дампа**.
- **Современный UI**: Адаптивный интерфейс на Tailwind CSS с темной темой и React Context API.

## 🛠 Технологический стек

- **Frontend**: React 19, TypeScript, React Context API.
- **OCR Engine**: Tesseract.js (локальное распознавание).
- **Database**: PostgreSQL с REST API (Node.js/Express).
- **Стилизация**: Tailwind CSS, FontAwesome 6.
- **API**: Web MediaDevices API для захвата видео, Axios для HTTP запросов.
- **Backend**: Node.js, Express, pg (PostgreSQL client).
- **Сборка**: Vite, ES Modules.

## 🚀 Быстрый старт

### Предварительные требования
- **Node.js** (версия 16 или выше)
- **PostgreSQL** (версия 12 или выше)
- **npm** или **yarn**

### Установка и запуск

1. **Клонируйте репозиторий:**
```bash
git clone https://github.com/your-username/visionocr.git
cd visionocr
```
> **Замените `https://github.com/your-username/visionocr.git` на актуальный URL вашего репозитория**

2. **Установите зависимости:**
```bash
# Frontend dependencies
npm install

# API server dependencies
cd server
npm install
cd ..
```

3. **Настройте базу данных:**
```bash
# Создайте базу данных PostgreSQL
createdb vision_db

# Или через SQL:
# CREATE DATABASE vision_db;
```

4. **Настройте переменные окружения:**
```bash
# Скопируйте пример конфигурации
cp server/env-example.txt server/.env

# Отредактируйте server/.env с вашими настройками PostgreSQL
```

5. **Запустите API сервер:**
```bash
cd server
npm start
# Сервер запустится на http://localhost:3001
```

6. **Запустите frontend (в новом терминале):**
```bash
# Из корневой папки проекта
npm run dev
# Приложение будет доступно на http://localhost:5173
```

## ⚙️ Настройка

### Подключение к базе данных
1. Откройте приложение в браузере
2. Перейдите в **Settings** → **PostgreSQL Integration**
3. Введите строку подключения:
   ```
   postgresql://username:password@localhost:5432/vision_db
   ```
4. Нажмите **Test** для проверки подключения
5. Нажмите **Load from Database** для загрузки существующих данных

### Использование Context API
Проект использует React Context API для глобального управления состоянием:

```typescript
import { useAppContext } from './contexts/AppContext';

// В компоненте
const { settings, history, handleCapture } = useAppContext();
```

## 🏗 Архитектура проекта

```
VisionOCR/
├── frontend/           # React приложение
│   ├── contexts/       # React Context API
│   ├── components/     # React компоненты
│   ├── services/       # Сервисы (OCR, API)
│   └── types/          # TypeScript типы
├── server/            # Node.js API сервер
│   ├── server.js      # Express сервер
│   └── package.json   # Зависимости сервера
└── README.md          # Документация
```

## 🔧 Доступные скрипты

### Frontend
```bash
npm run dev      # Запуск dev сервера
npm run build    # Сборка для production
npm run preview  # Предварительный просмотр сборки
```

### API сервер
```bash
cd server
npm start        # Запуск сервера
npm run dev      # Запуск с nodemon (hot reload)
```

## 🛠 Использование

- **Dashboard**: Основной интерфейс с камерой и результатами распознавания
- **History**: Просмотр истории распознанных изображений
- **Settings**: Настройка камеры, базы данных и параметров распознавания

Все распознанные данные автоматически сохраняются в PostgreSQL и доступны для экспорта в SQL формате.

---
*Разработано с акцентом на эстетику и функциональность.*