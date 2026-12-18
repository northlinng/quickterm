# QuickTerm для iOS

Синхронизация по фразе с десктопным QuickTerm, список хостов и SSH-терминал (SwiftNIO SSH и SwiftTerm). Интерфейс на Liquid Glass для iOS 26, на старых системах обычные материалы. Протокол синхронизации: [../docs/SYNC.md](../docs/SYNC.md).

Пока поддержаны вход по паролю и по ключам ed25519 и ECDSA P-256 без пароля. Ключи RSA и ключи с паролем нет: NIOSSH не умеет RSA, а для зашифрованных ключей нужен bcrypt.

## Как открыть на Mac

Нужны Xcode 26 и [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```
brew install xcodegen
cd ios
xcodegen generate
open QuickTerm.xcodeproj
```

В Xcode: цель QuickTerm, вкладка Signing & Capabilities, выбери свою команду (бесплатного Apple ID достаточно, приложение живёт 7 дней), подключи iPhone и запусти.

Тесты: `xcodebuild test -project QuickTerm.xcodeproj -scheme QuickTerm -destination 'platform=iOS Simulator,name=iPhone 17' CODE_SIGNING_ALLOWED=NO`. Название симулятора подставь из `xcrun simctl list devices available`.

## Совместимость с десктопом

`QuickTermTests/fixture.json` создаёт Node-реализация (`node ios/scripts/make-fixture.js`). Тесты iOS расшифровывают его и сверяют результат, а тесты Node проверяют, что он не устарел. Если меняешь протокол, перегенерируй фикстуру.
