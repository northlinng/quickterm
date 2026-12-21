# Как помочь проекту

Баги и идеи: [Issues](https://github.com/northlinng/quickterm/issues). Для багов пригодится кнопка «Скопировать инфо для баг-репорта» в «О программе».

## Запуск для разработки

Нужен Node.js LTS.

```bash
npm ci
npm start
npm test
```

Структура: `src/main.js` — основной процесс Electron, SSH и хранилище; `src/preload.js` — безопасный мост между процессами; остальные файлы в `src/` — интерфейс. Протокол синхронизации описан в [docs/SYNC.md](docs/SYNC.md), на него есть тесты в `test/`.

## Commit messages

Все новые сообщения коммитов должны быть на английском языке. Используй короткую формулировку в повелительном наклонении и conventional-style prefix:

- `feat(autoqt): add service status commands`
- `fix(sftp): preserve remote file permissions`
- `docs: clarify release installation steps`
- `test(sync): cover incomplete transfers`
- `ci: validate Windows release packages`
- `chore(deps): update Electron`

Делай коммиты небольшими и тематическими. Не добавляй фиктивные записи об авторах и не меняй авторство чужих изменений.

## Pull requests

- Один PR — одна логическая задача.
- Перед отправкой проверь `npm test`.
- Для изменений приложения дождись успешной проверки Windows-сборки в GitHub Actions.
- Обнови README, документацию или CHANGELOG, если пользовательское поведение изменилось.
- Не добавляй пароли, токены, сертификаты и приватные ключи.

## Скриншоты и иконки

`python3 tools/make-screenshots.py` пересобирает картинки для README, `python3 tools/make-icons.py` создаёт иконки из `build/icon-source.png`.
