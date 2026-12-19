<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/logo-dark.png">
  <img src="src/logo-light.png" alt="quickterm" width="420">
</picture>

**Бесплатный опенсорсный SSH и SFTP клиент для Windows.**
Без подписок, аккаунтов и платных функций.

[![Релиз](https://img.shields.io/github/v/release/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases/latest)
[![Скачивания](https://img.shields.io/github/downloads/northlinng/quickterm/total?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases)
![Windows](https://img.shields.io/badge/Windows-10%2B-9ebefc?style=flat-square&labelColor=141a28)
![Electron](https://img.shields.io/badge/Electron-xterm.js%20%2B%20ssh2-9ebefc?style=flat-square&labelColor=141a28)

[**Скачать**](https://github.com/northlinng/quickterm/releases/latest) · [Что умеет](#что-умеет) · [Синхронизация](docs/SYNC.md) · [Запуск из исходников](#запуск-из-исходников)

<br>

<img src="docs/img/hosts.png" alt="Список хостов QuickTerm" width="860">

</div>

## Зачем
Хочется Termius-подобного удобства, но без подписки и облака. QuickTerm хранит всё у тебя на компьютере, секреты шифрует средствами Windows, а между устройствами данные переносит по короткой фразе, без своих серверов.

## Что умеет

**Подключения**
- Хосты, группы, теги и цветные метки, стартовый сниппет после входа
- ОС сервера определяется сама, и на карточке хоста появляется её логотип
- Анимация подключения, понятная ошибка с кнопкой «Повторить»
- Проверка ключа сервера, предупреждение при его смене

**Работа**
- Терминал с вкладками, сплитом и вводом сразу во все окна, локальный терминал
- SFTP в две панели, копирование файлов и папок
- Проброс портов Local и Remote (слушают только 127.0.0.1)
- Сниппеты, палитра команд (Ctrl+K), контекстные меню

**Ключи и безопасность**
- Связка ключей: генерация ed25519 и импорт своих
- Пароли и ключи шифруются через Windows DPAPI и не покидают основной процесс

**Синхронизация без аккаунтов**
- Нажал «Отправить» на одном устройстве, получил фразу из 8 слов, ввёл на другом, и хосты, ключи, сниппеты и туннели на месте
- Данные шифруются AES-256-GCM, ключ выводится из фразы, а транспортом служит бесплатный [ntfy.sh](https://ntfy.sh) (можно указать свой сервер). Протокол описан в [docs/SYNC.md](docs/SYNC.md)

**Внешний вид**
- Тёмная, светлая и системная темы, 7 схем терминала, 6 шрифтов, настраиваемые скругления и прозрачность
- Плавные анимации, которые можно отключить в настройках

<div align="center">
<img src="docs/img/connect.png" alt="Экран подключения" width="860">
</div>

## Установка
Скачай `QuickTerm-Setup-<версия>.exe` из [Releases](https://github.com/northlinng/quickterm/releases/latest) или `QuickTerm-Portable` без установки.

## Запуск из исходников
Нужен Node.js LTS.

    npm install
    npm start

Тесты: `npm test`. Сборка установщика: `npm run dist` (файлы появятся в `dist/`). Релиз на GitHub собирается сам при пуше тега `v*`.
Если локальный терминал не запускается: `npm run rebuild-pty`.

## Горячие клавиши
| Клавиши | Действие |
| --- | --- |
| Ctrl+K (или Ctrl+P) | палитра команд |
| Ctrl+Alt+B | ввод во все терминалы |
| Ctrl+Shift+C / V | копировать и вставить |

## Пока нет
AI-команд, Serial, SOCKS-проброса, лигатур в терминале.

<div align="center">
<sub>Сделано с любовью к терминалам · <code>&gt;_&lt;</code></sub>
</div>
