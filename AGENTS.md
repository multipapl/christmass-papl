# Christmas Papl

Особиста різдвяна листівка власника для друзів. Спілкування українською, на «ти».

- Запуск: `node serve.mjs`, далі <http://127.0.0.1:8018/strings/>. Як усе влаштовано: `strings/README.md`.
- Адреса: https://christmas.mykytapapl.workers.dev, особистий Cloudflare. Викладати на слово власника: `node strings/publish/go.mjs`.
- Листівка для когось: власник називає ім'я, ти робиш посилання за `strings/publish/names-with-key.md` (там ключ, файл не в git). Нове викладання для цього не потрібне.
- Підпис і заголовки: `strings/index.html`. Після зміни першого екрана оновити прев'ю: `node strings/cover/share.mjs`.
- Перевірки: `node checks/strings-names.mjs`, `node checks/strings-dist.mjs`. Браузер лише через `checks/browser.mjs`.
- `assets/` не в git: це чужі скани й моделі (Megascans, iMeshh, 3D Shaker), у відкритий репозиторій їх класти не можна. Без них листівка не запуститься, тож папку не видаляти.
