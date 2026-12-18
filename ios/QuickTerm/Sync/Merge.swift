import Foundation

struct Counts: Equatable {
    var added = 0
    var updated = 0
}

struct SyncReport: Equatable {
    var hosts = Counts()
    var keys = Counts()
    var snippets = Counts()
    var rules = Counts()
    var knownAdded = 0
    var knownConflicts = 0

    var summary: String {
        var lines = [
            "Хосты: новых \(hosts.added), обновится \(hosts.updated)",
            "Ключи: новых \(keys.added), обновится \(keys.updated)",
            "Сниппеты: новых \(snippets.added), обновится \(snippets.updated)",
            "Правила: новых \(rules.added), обновится \(rules.updated)",
            "Известные хосты: новых \(knownAdded)",
        ]
        if knownConflicts > 0 {
            lines[4] += ", с другим отпечатком (останутся ваши): \(knownConflicts)"
        }
        lines.append("")
        lines.append("Записи с тем же id будут заменены присланными. Ничего не удаляется.")
        return lines.joined(separator: "\n")
    }
}

struct ExportInfo: Equatable {
    var hosts = 0
    var keys = 0
    var snippets = 0
    var rules = 0
    var skippedKeys = 0
}

// Правила слияния: docs/SYNC.md
enum SyncMerge {
    static func apply(_ bundle: WireBundle, to local: Snapshot, secrets: SecretStore) throws -> (Snapshot, SyncReport) {
        guard bundle.v == 1 else { throw SyncError("Пакет от другой версии QuickTerm, обнови приложение") }
        var snap = local
        var report = SyncReport()

        for w in bundle.hosts {
            let h = Host(id: w.id, name: w.name, host: w.host, port: w.port?.value, user: w.user ?? "",
                         keyId: w.keyId, startSnippet: w.startSnippet, color: w.color, group: w.group, tags: w.tags)
            if let i = snap.hosts.firstIndex(where: { $0.id == h.id }) {
                snap.hosts[i] = h
                report.hosts.updated += 1
            } else {
                snap.hosts.append(h)
                report.hosts.added += 1
            }
            // Нет пароля в пакете: локальный остаётся
            if let p = w.password, !p.isEmpty { secrets.set("host:" + h.id, p) }
        }

        for w in bundle.keys {
            let k = KeyMeta(id: w.id, name: w.name ?? "", type: w.type ?? "", pub: w.pub ?? "")
            if let i = snap.keys.firstIndex(where: { $0.id == k.id }) {
                snap.keys[i] = k
                report.keys.updated += 1
            } else {
                snap.keys.append(k)
                report.keys.added += 1
            }
            secrets.set("key:" + k.id, w.priv)
            if let pp = w.passphrase, !pp.isEmpty {
                secrets.set("keypass:" + k.id, pp)
            } else {
                secrets.remove("keypass:" + k.id)
            }
        }

        for w in bundle.snippets {
            let s = Snippet(title: w.title, cmd: w.cmd)
            if let i = snap.snippets.firstIndex(where: { $0.title == s.title }) {
                snap.snippets[i] = s
                report.snippets.updated += 1
            } else {
                snap.snippets.append(s)
                report.snippets.added += 1
            }
        }

        for w in bundle.rules {
            let r = Rule(id: w.id, name: w.name ?? "", hostId: w.hostId ?? "", type: w.type ?? "local",
                         srcPort: w.srcPort?.value, dstHost: w.dstHost ?? "127.0.0.1", dstPort: w.dstPort?.value)
            if let i = snap.rules.firstIndex(where: { $0.id == r.id }) {
                snap.rules[i] = r
                report.rules.updated += 1
            } else {
                snap.rules.append(r)
                report.rules.added += 1
            }
        }

        // Отпечатки серверов: при расхождении остаётся локальный
        for (id, fp) in bundle.known {
            if let old = snap.known[id] {
                if old != fp { report.knownConflicts += 1 }
            } else {
                snap.known[id] = fp
                report.knownAdded += 1
            }
        }
        return (snap, report)
    }

    static func export(_ snap: Snapshot, secrets: SecretStore) -> (WireBundle, ExportInfo) {
        var info = ExportInfo()
        let hosts = snap.hosts.map { h in
            WireHost(id: h.id, name: h.name, host: h.host, port: FlexInt(h.port), user: h.user,
                     password: secrets.get("host:" + h.id), keyId: h.keyId, startSnippet: h.startSnippet,
                     color: h.color, group: h.group, tags: h.tags)
        }
        var keys: [WireKey] = []
        for k in snap.keys {
            guard let priv = secrets.get("key:" + k.id) else {
                info.skippedKeys += 1
                continue
            }
            keys.append(WireKey(id: k.id, name: k.name, type: k.type, pub: k.pub, priv: priv,
                                passphrase: secrets.get("keypass:" + k.id)))
        }
        let snippets = snap.snippets.map { WireSnippet(title: $0.title, cmd: $0.cmd) }
        let rules = snap.rules.map { r in
            WireRule(id: r.id, name: r.name, hostId: r.hostId, type: r.type,
                     srcPort: FlexInt(r.srcPort), dstHost: r.dstHost, dstPort: FlexInt(r.dstPort))
        }
        info.hosts = hosts.count
        info.keys = keys.count
        info.snippets = snippets.count
        info.rules = rules.count
        let bundle = WireBundle(v: 1, created: Date().timeIntervalSince1970 * 1000, hosts: hosts, keys: keys,
                                snippets: snippets, rules: rules, known: snap.known)
        return (bundle, info)
    }
}
