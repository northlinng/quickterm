# QuickTerm для iOS

Синхронизация по фразе с десктопным QuickTerm, список хостов и SSH-терминал (SwiftNIO SSH и SwiftTerm). Интерфейс на Liquid Glass для iOS 26, на старых системах обычные материалы. Протокол синхронизации: [../docs/SYNC.md](../docs/SYNC.md).

Пока поддержаны вход по паролю и по ключам ed25519 и ECDSA P-256 без пароля. Ключи RSA и ключи с паролем нет: NIOSSH не умеет RSA, а для зашифрованных ключей нужен bcrypt.

## Как запустить на Mac и поставить на iPhone

Нужно: Mac, Xcode 26 (бесплатно в App Store), Apple ID (бесплатного достаточно), iPhone и кабель.

1. Поставь **Xcode** из App Store, открой его один раз, согласись с лицензией и дай доустановить компоненты.
2. Открой **Терминал** (Spotlight, `Terminal`). Если нет Homebrew, поставь его командой с сайта [brew.sh](https://brew.sh).
3. Выполни по очереди:
   ```
   brew install xcodegen
   git clone https://github.com/northlinng/quickterm.git
   cd quickterm
   git checkout ios-ssh
   cd ios
   xcodegen generate
   open QuickTerm.xcodeproj
   ```
4. В Xcode: **Xcode → Settings → Accounts → +**, войди своим Apple ID.
5. Слева сверху кликни синий значок проекта **QuickTerm**, выбери цель **QuickTerm**, вкладка **Signing & Capabilities**. Галочка **Automatically manage signing**, в **Team** выбери свой Apple ID (Personal Team). Если пишет, что Bundle Identifier занят, поменяй его на свой, например `io.github.твойник.quickterm.ios`.
6. Подключи iPhone кабелем, разблокируй, нажми «Доверять». На телефоне включи **Настройки → Конфиденциальность и безопасность → Режим разработчика**, перезагрузись.
7. Наверху Xcode в списке устройств выбери свой iPhone и нажми **▶**. Первая сборка долгая: Xcode скачает библиотеки.
8. Если iPhone пишет «Недоверенный разработчик»: **Настройки → Основные → VPN и управление устройством** → твой Apple ID → **Доверять**.

С бесплатным Apple ID приложение работает 7 дней, потом нажми ▶ ещё раз. Тесты: выбери симулятор и нажми **⌘U**. Если Xcode покажет красные ошибки, скопируй их текст.

## Совместимость с десктопом

`QuickTermTests/fixture.json` создаёт Node-реализация (`node ios/scripts/make-fixture.js`). Тесты iOS расшифровывают его и сверяют результат, а тесты Node проверяют, что он не устарел. Если меняешь протокол, перегенерируй фикстуру.
