import Foundation

// Транспорт через ntfy: бесплатно и без аккаунта, адрес сервера можно заменить на свой
struct NtfyTransport: SyncTransport {
    let base: String

    init(server: String) throws {
        var s = server.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty { s = "https://ntfy.sh" }
        while s.hasSuffix("/") { s.removeLast() }
        guard s.hasPrefix("https://") || s.hasPrefix("http://"), URL(string: s) != nil else {
            throw SyncError("Адрес сервера должен начинаться с https://")
        }
        base = s
    }

    private static func check(_ response: URLResponse) throws {
        guard let http = response as? HTTPURLResponse else { return }
        if http.statusCode == 429 {
            throw SyncError("Сервер просит подождать (лимит запросов). Попробуй через минуту")
        }
        guard (200..<300).contains(http.statusCode) else {
            throw SyncError("Сервер ответил \(http.statusCode)")
        }
    }

    func put(topic: String, messages: [String]) async throws {
        guard let url = URL(string: "\(base)/\(topic)") else { throw SyncError("Неверный адрес сервера") }
        for m in messages {
            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.timeoutInterval = 20
            request.setValue("text/plain; charset=utf-8", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data(m.utf8)
            let (_, response) = try await URLSession.shared.data(for: request)
            try NtfyTransport.check(response)
        }
    }

    func get(topic: String) async throws -> [SyncEvent] {
        guard let url = URL(string: "\(base)/\(topic)/json?poll=1&since=all") else {
            throw SyncError("Неверный адрес сервера")
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 20
        let (data, response) = try await URLSession.shared.data(for: request)
        try NtfyTransport.check(response)
        var out: [SyncEvent] = []
        let text = String(decoding: data, as: UTF8.self)
        for line in text.split(whereSeparator: { $0.isNewline }) {
            guard let obj = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any],
                  let event = obj["event"] as? String, event == "message",
                  let message = obj["message"] as? String else { continue }
            let time = (obj["time"] as? Double) ?? 0
            out.append(SyncEvent(time: time, message: message))
        }
        return out
    }
}
