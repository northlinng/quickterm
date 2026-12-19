import Foundation
import SwiftUI

// Список хостов и остальное лежит в JSON в Application Support, секреты в Keychain
@MainActor
final class Store: ObservableObject {
    @Published private(set) var snapshot = Snapshot()
    let secrets: SecretStore
    private let url: URL

    init(secrets: SecretStore = KeychainSecrets(), url: URL? = nil) {
        self.secrets = secrets
        if let url = url {
            self.url = url
        } else {
            let dir = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                    appropriateFor: nil, create: true))
                ?? FileManager.default.temporaryDirectory
            self.url = dir.appendingPathComponent("store.json")
        }
        if let data = try? Data(contentsOf: self.url),
           let loaded = try? JSONDecoder().decode(Snapshot.self, from: data) {
            snapshot = loaded
        }
    }

    func replace(_ newValue: Snapshot) {
        snapshot = newValue
        persist()
    }

    func setKnown(_ id: String, _ fingerprint: String) {
        snapshot.known[id] = fingerprint
        persist()
    }

    func deleteHost(_ id: String) {
        snapshot.hosts.removeAll { $0.id == id }
        secrets.remove("host:" + id)
        persist()
    }

    private func persist() {
        guard let data = try? JSONEncoder().encode(snapshot) else { return }
        try? data.write(to: url, options: [.atomic, .completeFileProtection])
    }
}

extension Color {
    // "#9ebefc" → цвет; при ошибке остаётся цвет по умолчанию
    init(hex: String?) {
        let s = (hex ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        var v: UInt64 = 0x9ebefc
        if s.count == 6 { _ = Scanner(string: s).scanHexInt64(&v) }
        self.init(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
    }
}
