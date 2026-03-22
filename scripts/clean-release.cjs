#!/usr/bin/env node
/**
 * Удаляет каталог release/ перед electron-builder.
 * На Windows «Access is denied» = закройте EXE из release\win-unpacked и окно Проводника в этой папке.
 */
const fs = require('fs');
const path = require('path');

const release = path.join(__dirname, '..', 'release');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

(async () => {
  if (!fs.existsSync(release)) {
    console.log('[clean-release] skip (no release/)');
    return;
  }
  for (let i = 1; i <= 15; i++) {
    try {
      fs.rmSync(release, { recursive: true, force: true });
      console.log('[clean-release] removed release/');
      return;
    } catch (e) {
      const code = e && e.code;
      const msg = e && e.message ? String(e.message) : String(e);
      console.warn(`[clean-release] attempt ${i}/15 (${code || 'err'}): ${msg}`);
      if (i === 15) {
        console.error(
          '[clean-release] Не удалось удалить release/. Сделайте:\n' +
            '  1) Закройте «VisionOCR Hub», если запущен из release\\win-unpacked\n' +
            '  2) В диспетчере задач завершите процессы этого приложения\n' +
            '  3) Закройте Проводник, открытый внутри release\\\n' +
            '  4) Временно приостановите антивирус для этой папки\n' +
            '  5) Удалите вручную папку release и снова: npm run electron:build'
        );
        process.exit(1);
      }
      await sleep(500);
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
