# Выгрузка на GitHub

## Подготовка к первому push

Репозиторий: https://github.com/SakuraInside/VisionOCR

### 1. Сброс уже добавленных файлов (если были)

Если ранее добавили `release/`, `.vs/` или `node_modules`:

```bash
git reset HEAD release/
git reset HEAD .vs/
git rm -r --cached release/ 2>nul || true
git rm -r --cached .vs/ 2>nul || true
```

### 2. Добавить изменения

```bash
git add .
git status   # проверьте, что release/, node_modules, .vs не попадают
```

### 3. Первый коммит

```bash
git add .
git commit -m "VisionOCR Hub: EasyOCR, Electron, PostgreSQL"
```

### 4. Подключить remote и отправить

```bash
git remote add origin https://github.com/SakuraInside/VisionOCR.git
git branch -M main
git push -u origin main
```

Если remote уже есть — проверьте URL:

```bash
git remote -v
git remote set-url origin https://github.com/SakuraInside/VisionOCR.git
```

### Файлы, которые не попадут в git (.gitignore)

- `node_modules/`
- `dist/`
- `release/`
- `.vs/`, `.cursor/`
- `__pycache__/`, `.EasyOCR/`
- `.env`, `*.log`
