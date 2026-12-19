<div align="center">

<img src="docs/img/quickterm-banner.svg" alt="QuickTerm — SSH и SFTP для Windows" width="100%">

**Бесплатный SSH- и SFTP-клиент для Windows.**
Удобный терминал, локальное хранение данных и синхронизация без аккаунта.

[![Последний релиз](https://img.shields.io/github/v/release/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases/latest)
[![Загрузки](https://img.shields.io/github/downloads/northlinng/quickterm/total?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases)
![Windows 10+](https://img.shields.io/badge/Windows-10%2B-9ebefc?style=flat-square&labelColor=141a28)
![Electron](https://img.shields.io/badge/Electron-33-9ebefc?style=flat-square&labelColor=141a28)
![License](https://img.shields.io/badge/license-MIT-9ebefc?style=flat-square&labelColor=141a28)

[**Скачать QuickTerm**](https://github.com/northlinng/quickterm/releases/latest) · [Возможности](#возможности) · [Синхронизация](docs/SYNC.md) · [Разработка](#запуск-из-исходников)

</div>

---

## Интерфейс

![Список подключений QuickTerm](docs/img/hosts.png)

## Возможности

| Подключения | Терминал и файлы |
| --- | --- |
| Хосты, группы, теги и цветные метки | Вкладки, разделение терминала и локальная консоль |
| Автоматическое определение ОС сервера | SFTP с двумя панелями |
| Проверка ключа сервера и предупреждение при его смене | Копирование файлов и папок |
| Стартовые сниппеты после подключения | Проброс Local и Remote портов |

| Ключи и безопасность | Внешний вид |
| --- | --- |
| Генерация и импорт ключей Ed25519 | Тёмная, светлая и системная темы |
| Шифрование паролей и ключей через Windows DPAPI | 7 цветовых схем терминала и 6 шрифтов |
| Секреты не покидают основной процесс приложения | Настраиваемые скругления и прозрачность |
| Понятные предупреждения при смене ключа сервера | Анимации можно отключить |

## Синхронизация без аккаунтов

QuickTerm умеет переносить настройки между устройствами без регистрации и собственного облачного аккаунта.

1. На первом устройстве нажми **«Отправить»**.
2. Получи короткую фразу из восьми слов.
3. Введи её на втором устройстве — хосты, ключи, сниппеты и туннели будут перенесены.

Данные защищены **AES-256-GCM**, а ключ шифрования выводится из фразы. Для передачи используется [ntfy.sh](https://ntfy.sh); при желании можно указать собственный сервер.

Подробности — в [описании протокола синхронизации](docs/SYNC.md).

## Подключение

![Экран подключения к серверу](docs/img/connect.png)

## Установка

Скачай актуальную версию на странице [**Releases**](https://github.com/northlinng/quickterm/releases/latest):

- **QuickTerm-Setup** — обычный установщик Windows.
- **QuickTerm-Portable** — портативная версия без установки.

## Запуск из исходников

Понадобится Node.js LTS.

```bash
npm install
npm start
```

Полезные команды:

| Команда | Назначение |
| --- | --- |
| `npm test` | Запуск тестов |
| `npm run dist` | Сборка установщика и portable-версии |
| `npm run rebuild-pty` | Пересборка нативного модуля локального терминала |

Релизы на GitHub собираются автоматически при отправке тега вида `v*`.

## Горячие клавиши

| Клавиши | Действие |
| --- | --- |
| `Ctrl+K` или `Ctrl+P` | Палитра команд |
| `Ctrl+Alt+B` | Ввод сразу во все терминалы |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Копирование и вставка |

## Пока не поддерживается

AI-команды, Serial и SOCKS-проброс, лигатуры в терминале.

---

<div align="center">

Сделано с любовью к терминалам · <code>&gt;_&lt;</code>

</div>
