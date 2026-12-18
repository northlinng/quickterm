# QuickTerm для iOS

Первый этап: синхронизация по фразе с десктопным QuickTerm и список хостов (Liquid Glass на iOS 26, на старых системах обычные материалы). Подключение по SSH будет следующим этапом. Протокол: [../docs/SYNC.md](../docs/SYNC.md).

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
