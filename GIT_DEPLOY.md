# Выгрузка проекта на Git

## Подготовка (уже сделано)
- `.gitignore` обновлён: исключены `release/`, `node_modules`, `server/.env`, `VisionOCR-master/`, `server/smtp-config.json`
- Секреты не попадут в репозиторий

## Команды для выгрузки

```powershell
# 1. Проверить статус
git status

# 2. Добавить все изменения
git add .

# 3. Коммит
git commit -m "VisionOCR Hub: авторизация по почте, Configuration, SmtpSaveButton, admin"

# 4. Если remote ещё не добавлен:
git remote add origin https://github.com/SakuraInside/VisionOCR.git

# 5. Отправить на GitHub
git push -u origin main
```

Если `git push` выдаёт ошибку про расхождение веток:
```powershell
git push origin main --force
```

## Перед первым пушем
- Убедитесь, что `server/.env` не в репозитории (в нём пароли БД)
- Файл `server/.env.example` — шаблон без секретов, его можно коммитить
