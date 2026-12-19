import Foundation
import Security

// Секреты (пароли, приватные ключи) хранятся отдельно от списка хостов
// Имена записей: host:<id>, key:<id>, keypass:<id>
protocol SecretStore: AnyObject {
    func get(_ account: String) -> String?
    func set(_ account: String, _ value: String)
    func remove(_ account: String)
}

final class MemorySecrets: SecretStore {
    var items: [String: String] = [:]
    func get(_ account: String) -> String? { return items[account] }
    func set(_ account: String, _ value: String) { items[account] = value }
    func remove(_ account: String) { items.removeValue(forKey: account) }
}

final class KeychainSecrets: SecretStore {
    private let service = "io.github.northlinng.quickterm"

    private func query(_ account: String) -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    func get(_ account: String) -> String? {
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    func set(_ account: String, _ value: String) {
        let data = Data(value.utf8)
        let status = SecItemUpdate(query(account) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var q = query(account)
            q[kSecValueData as String] = data
            q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(q as CFDictionary, nil)
        }
    }

    func remove(_ account: String) {
        SecItemDelete(query(account) as CFDictionary)
    }
}
