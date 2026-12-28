<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/logo-dark.png">
  <img src="src/logo-light.png" alt="quickterm" width="420">
</picture>

**Бесплатный открытый SSH и SFTP клиент для Windows, Linux и macOS.**
Без подписок, аккаунтов и платных функций.

[![Релиз](https://img.shields.io/github/v/release/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases/latest)
[![Скачивания](https://img.shields.io/github/downloads/northlinng/quickterm/total?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/northlinng/quickterm/ci.yml?branch=main&style=flat-square&label=tests&labelColor=141a28)](https://github.com/northlinng/quickterm/actions/workflows/ci.yml)
[![Лицензия](https://img.shields.io/github/license/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](LICENSE)
![Платформы](https://img.shields.io/badge/Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-9ebefc?style=flat-square&labelColor=141a28)

[English](README.md) · **Русский**

[**Скачать**](https://github.com/northlinng/quickterm/releases/latest) · [Возможности](#возможности) · [Синхронизация](#синхронизация-без-аккаунтов) · [Безопасность](#безопасность) · [Из исходников](#запуск-из-исходников)

<br>

<img src="docs/img/hosts.png" alt="Список хостов QuickTerm" width="880">

</div>

## Зачем
Хочется удобства уровня Termius, но без подписки и облака. QuickTerm хранит всё на твоём компьютере, секреты шифрует средствами Windows, а между устройствами данные переносит по короткой фразе, без своих серверов и аккаунтов.

<table>
<tr>
<td width="50%"><img src="docs/img/terminal.png" alt="Терминал с zsh и powerline"><br><sub><b>Терминал под zsh.</b> Powerline, Nerd Font, сплошные рамки, Unicode 11.</sub></td>
<td width="50%"><img src="docs/img/connect.png" alt="Экран подключения"><br><sub><b>Экран подключения</b> с понятной ошибкой и кнопкой «Повторить».</sub></td>
</tr>
</table>

## Возможности

**Подключения**
- Хосты, группы, теги, свой цвет карточки, стартовый сниппет после входа
- ОС сервера определяется сама: на карточке её логотип и цвет
- Клик по карточке подключает, по наведению появляются SFTP и «Редактировать»
- Проверка ключа сервера, предупреждение при его смене

**Терминал**
- Вкладки, сплит, ввод сразу во все окна, локальный терминал
- Нормальная отрисовка zsh: powerline и иконки Nerd Font, рамки без разрывов, эмодзи и CJK
- 7 цветовых схем, 6 шрифтов, настраиваемые скругления и прозрачность

**Файлы и сеть**
- SFTP в две панели, копирование файлов и папок, drag and drop из проводника и в него, встроенный редактор конфигов и текстовых файлов
- Проброс портов Local и Remote (слушают только 127.0.0.1)
- Сниппеты, палитра команд (`Ctrl+K`), контекстные меню

**Сервер**
- Необязательная строка метрик под терминалом: процессор, память, диск, сеть, аптайм
- Подсказки по ошибкам: красная черта у узнанной ошибки, по клику объяснение и исправление в один клик (офлайн)
- Импорт из OpenSSH, PuTTY, WinSCP, FileZilla, MobaXterm, Termius (CSV, ключи перетаскиванием); зашифрованный экспорт

**Ключи**
- Связка ключей: генерация ed25519 и импорт своих

**AutoQT**
- Опишите задачу словами («что жрёт процессор», «kill all nginx processes», «открой порт 80»), и команда появится в терминале. Работает на правилах, без нейросети и без интернета, понимает русский и английский
- Опасные команды с предупреждением, у совсем разрушительных нет вариантов запуска; кнопка «Я знаю, что делаю» отключает предупреждения

**Интерфейс**
- Русский и английский, выбор в настройках
- Скины: восемь готовых (Север, Закат, Мята, Неон, Лаванда, Сакура и сезонные Новый год и Хэллоуин), тёмная, светлая и системная темы для «Севера», свой заголовок окна, сворачиваемая панель (`Ctrl+B`)
- Обновление на месте, без окна установщика (Windows)
- Автообновление как у Discord и Steam: новая версия качается в фоне и ставится при закрытии, или сразу по кнопке «Перезапустить» в уведомлении
- Плавные анимации, которые отключаются в настройках

## Синхронизация без аккаунтов
Нажал «Отправить» на одном устройстве, получил фразу из 8 слов, ввёл её на другом, и хосты, ключи, сниппеты и туннели на месте.

- Данные шифруются на устройстве (AES-256-GCM), ключ выводится из фразы
- Транспорт: бесплатный [ntfy.sh](https://ntfy.sh), можно указать свой сервер
- Перед отправкой и перед применением показывается подтверждение, ничего не удаляется
- Протокол описан в [docs/SYNC.ru.md](docs/SYNC.ru.md), на него есть тесты

## Безопасность
- Пароли и пароли от ключей шифруются через Windows DPAPI (`safeStorage`) и не передаются в окно интерфейса
- Телеметрии нет. Сетевые обращения кроме SSH: запрос к GitHub по кнопке «Проверить обновления» и ntfy при синхронизации
- Подробности и как сообщить об уязвимости: [SECURITY.md](SECURITY.md)

## Установка
Скачай файл из [Releases](https://github.com/northlinng/quickterm/releases/latest):

| Система | Файл | Заметки |
| --- | --- | --- |
| Windows 10+ (x64) | `QuickTerm-Setup-<версия>.exe` или `QuickTerm-Portable-<версия>.exe` | Скоро и через winget: `winget install northling.QuickTerm`, когда пакет примут |
| Linux (x64, arm64) | `QuickTerm-<версия>-linux-<arch>.AppImage` или `.deb` | AppImage обновляется сам, deb нет. Чтобы сохранять пароли, нужна связка ключей (gnome-keyring или KWallet) |
| macOS (Apple Silicon, Intel) | `QuickTerm-<версия>-mac-<arch>.dmg` | Пока без нотаризации: при первом запуске открой «Настройки → Конфиденциальность и безопасность» и нажми Open Anyway. Сочетания клавиш с Cmd вместо Ctrl |

Сборки пока не подписаны сертификатом, поэтому SmartScreen в Windows может показать предупреждение: нажми «Подробнее», затем «Выполнить в любом случае». Исходники открыты, собрать можно самому. К каждому релизу прилагается `SHA256SUMS.txt` для проверки.

## Запуск из исходников
Нужен Node.js LTS.

    npm install
    npm start

Тесты: `npm test`. Пакеты: `npm run dist` (Windows), `npm run dist:linux`, `npm run dist:mac` (каждый на своей ОС, файлы в `dist/`). Релиз собирается и публикуется сам, когда новая версия попадает в `main`.
Если локальный терминал не запускается: `npm run rebuild-pty`.

## Горячие клавиши
| Клавиши | Действие |
| --- | --- |
| `Ctrl+K` (или `Ctrl+P`) | палитра команд |
| `Ctrl+B` | свернуть и развернуть боковую панель |
| `Ctrl+Alt+B` | ввод во все терминалы |
| `Ctrl+Shift+C` / `V` | копировать и вставить |
| `Ctrl+Shift+A` | AutoQT: запрос под терминалом |

## Планы
Дальше: ИИ-агенты для AutoQT и подсказок по ошибкам (0.4.4), SOCKS-прокси, подпись сборок. Пока нет: Serial, лигатур в терминале. Идеи и баги: [Issues](https://github.com/northlinng/quickterm/issues), как помочь: [CONTRIBUTING.md](CONTRIBUTING.md). История версий: [CHANGELOG.ru.md](CHANGELOG.ru.md).

<div align="center">
<br>
<sub>MIT · сделано с любовью к терминалам · <code>&gt;_&lt;</code></sub>
</div>
