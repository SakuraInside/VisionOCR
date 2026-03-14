# Исправление ошибки "failed to push some refs"

## Вариант A — Перезаписать GitHub своим кодом (если старые коммиты на GitHub не нужны)

```powershell
cd c:\VisionOCR-master
git push origin main --force
```

⚠️ Это удалит коммиты, которые есть на GitHub, но нет у вас локально.

---

## Вариант B — Объединить с историей на GitHub (сохранить всё)

```powershell
cd c:\VisionOCR-master
git pull origin main --no-rebase
# Если будут конфликты — разрешите их, затем:
git add .
git commit -m "Merge remote"
git push origin main
```

---

## Вариант C — Ошибка аутентификации

Если при push просит логин/пароль:

1. Используйте **Personal Access Token** вместо пароля:
   - GitHub → Settings → Developer settings → Personal access tokens
   - Создайте токен с правами `repo`
   - При `git push` введите логин и вместо пароля — токен

2. Либо настройте SSH:
   ```powershell
   git remote set-url origin git@github.com:SakuraInside/VisionOCR.git
   git push origin main
   ```
