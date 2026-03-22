#КАК ВЫГРУЖАТЬ ИЗМЕНЕНИЯ
1 - создать новый терминал
2 - git init
3 - git add .
4 - git commit -m "текст внесенных изменений"
5 - git remote add origin https://github.com/SakuraInside/VisionOCR.git
6 - git branch -M main
7 - git push -u origin main(если выдаст ошибку вставляй то что после слеша)/git push origin main --force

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
    - **PostgreSQL** с автоматическим сохранением данных.
    - Локальная база данных (History Log) с fallback на localStorage.
    - Экспорт всей истории в формате **SQL дампа**.
- **Современный UI**: Адаптивный интерфейс на Tailwind CSS с темной темой и React Context API.

## 🛠 Технологический стек

- **Frontend**: React 19, TypeScript, React Context API.
- **OCR Engine**: EasyOCR (Python, локальное распознавание en/ru).
- **Database**: PostgreSQL (Node.js/Express API).
- **Стилизация**: Tailwind CSS, FontAwesome 6.
- **API**: Web MediaDevices API для захвата видео, Axios для HTTP запросов.
- **Backend**: Node.js, Express, pg (PostgreSQL).
- **Сборка**: Vite, ES Modules.

## ⚠️ Если Windows блокирует запуск EXE

Сообщение *«Интеллектуальное управление приложениями заблокировало приложение»* означает Smart App Control. Его нужно отключить:

1. **Безопасность Windows** → **Управление приложениями и браузером**
2. **Интеллектуальное управление приложениями** → переключатель **Выкл.**

Либо: **Параметры** → **Конфиденциальность и безопасность** → **Безопасность Windows** → **Интеллектуальное управление приложениями** → **Выкл.**

Если блокирует только SmartScreen (есть «Подробнее»): нажмите **«Подробнее»** → **«Всё равно выполнить»**.

Подробнее: файл `КАК_ЗАПУСТИТЬ.txt` рядом с EXE.

---

## 🚀 Быстрый старт

### Предварительные требования
- **Node.js** (версия 16 или выше)
- **npm** или **yarn**
- **Python 3.8+** (для EasyOCR)

### EasyOCR (Python)
Для распознавания текста нужны Python и EasyOCR. **Важно: используйте два дефиса `--`, не тире.**

```cmd
cd ocr-server
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Или запустите `ocr-server\install.bat` (двойной клик).

### Установка и запуск

1. **Клонируйте репозиторий:**
```bash
git clone https://github.com/SakuraInside/VisionOCR.git
cd VisionOCR
```

2. **Установите зависимости:**
```bash
npm install
cd server && npm install && cd ..
```

3. **Восстановите модели** (после клонирования с GitHub):
```bash
npm run restore-models
```
Скрипт соберёт из `splits/` файлы моделей (`.pth`) и LMDB датасетов.

4. **Запуск (выберите один способ):**

**Способ A — Electron (рекомендуется, всё в одном):**
```bash
npm run electron:dev
```
Запускает приложение, API (3001) и OCR (5555) автоматически.

**Способ B — Веб-режим (Vite + API + OCR в одном окне):**
```bash
npm run dev:all
```
Откроется http://localhost:5173, API на 3001, OCR на 5555.

**Способ C — По отдельности:**
```bash
# Терминал 1
npm run start:api
# Терминал 2
npm run start:ocr
# Терминал 3
npm run dev
```

## ⚙️ Настройка

### База данных (PostgreSQL)
1. Запустите PostgreSQL, создайте БД: `CREATE DATABASE vision_db;`
2. Создайте пользователя: `CREATE USER admin WITH PASSWORD 'password';` (или свои креды)
3. В приложении: **Settings** → **PostgreSQL** → введите строку `postgresql://admin:password@localhost:5432/vision_db`
4. Нажмите **Проверить**. При ошибке — проверьте, что PostgreSQL запущен и креды верны.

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
├── components/        # React компоненты
├── contexts/          # React Context API
├── services/          # OCR, API
├── electron/         # Electron main
├── ocr-server/       # Python EasyOCR (порт 5555)
├── server/           # Node.js API + PostgreSQL (порт 3001)
├── scripts/           # Скрипты запуска OCR
├── build/             # Дополнительные файлы для сборки
└── dist/              # Сборка Vite (после npm run build)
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