# Как помочь проекту

Баги и идеи: [Issues](https://github.com/northlinng/quickterm/issues). Для багов пригодится кнопка «Скопировать инфо для баг-репорта» в «О программе».

## Запуск для разработки
Нужен Node.js LTS.

    npm install
    npm start
    npm test

Структура: `src/main.js` (процесс Electron, SSH, хранилище), `src/preload.js` (мост), остальные файлы в `src/` это интерфейс. Протокол синхронизации описан в `docs/SYNC.md`, на него есть тесты в `test/`.

## Pull request
- Небольшие правки лучше одним PR с понятным описанием.
- Перед отправкой проверь `npm test`.
- Секреты и приватные ключи в коммиты не добавляй.

## Скриншоты и иконки
`python3 tools/make-screenshots.py` пересобирает картинки для README, `python3 tools/make-icons.py` иконки из `build/icon-source.png`.
