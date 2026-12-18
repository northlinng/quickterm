import SwiftUI

private struct PendingImport: Identifiable {
    let id = UUID()
    let bundle: WireBundle
    let report: SyncReport
}

struct SyncView: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @AppStorage("syncServer") private var server = ""

    @State private var phrase = ""
    @State private var busy = false
    @State private var message: String?
    @State private var pending: PendingImport?
    @State private var sentPhrase: String?
    @State private var confirmSend = false

    private var phraseEmpty: Bool { phrase.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func field(_ placeholder: String, text: Binding<String>) -> some View {
        TextField(placeholder, text: text, axis: .vertical)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .lineLimit(1...3)
            .padding(12)
            .background(Color.black.opacity(0.25), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        GlassSection("Получить с другого устройства",
                                     footer: "Введи фразу, которую показало первое устройство. Перед применением покажем, что изменится.") {
                            field("восемь слов через пробел или дефис", text: $phrase)
                            Button("Получить") { receive() }
                                .glassButton(prominent: true)
                                .disabled(busy || phraseEmpty)
                        }

                        GlassSection("Отправить на другое устройство",
                                     footer: "Фраза одноразовая: не пересылай её открыто и не используй повторно. Данные лежат на сервере несколько часов.") {
                            Button("Отправить") { confirmSend = true }
                                .glassButton(prominent: true)
                                .disabled(busy)
                            if let p = sentPhrase {
                                Text(p)
                                    .font(.system(.body, design: .monospaced))
                                    .textSelection(.enabled)
                                    .padding(12)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .glassCard(cornerRadius: 14, tint: Color(hex: "#9ebefc").opacity(0.25))
                                HStack {
                                    Button("Скопировать") { UIPasteboard.general.string = p }
                                        .glassButton()
                                    ShareLink(item: p) { Text("Поделиться") }
                                        .glassButton()
                                }
                            }
                        }

                        GlassSection("Сервер синхронизации",
                                     footer: "По умолчанию бесплатный ntfy.sh. Можно указать свой ntfy-сервер. Данные на нём всегда зашифрованы.") {
                            TextField("https://ntfy.sh", text: $server)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .keyboardType(.URL)
                                .padding(12)
                                .background(Color.black.opacity(0.25), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }

                        if busy {
                            ProgressView()
                                .frame(maxWidth: .infinity)
                        }
                        if let m = message {
                            Text(m)
                                .padding(16)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .glassCard(cornerRadius: 22)
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("Синхронизация")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Закрыть") { dismiss() }
                }
            }
            .alert("Принять данные?", isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } }),
                   presenting: pending) { p in
                Button("Принять") { apply(p) }
                Button("Отмена", role: .cancel) {}
            } message: { p in
                Text(p.report.summary)
            }
            .alert("Отправить данные?", isPresented: $confirmSend) {
                Button("Отправить") { send() }
                Button("Отмена", role: .cancel) {}
            } message: {
                Text("Пароли и приватные ключи уйдут на сервер синхронизации в зашифрованном виде. Расшифровать их сможет только тот, кто знает фразу.")
            }
        }
    }

    @MainActor private func receive() {
        busy = true
        message = nil
        let text = phrase
        let serverText = server
        Task { @MainActor in
            do {
                let transport = try NtfyTransport(server: serverText)
                let bundle = try await SyncClient.receive(phrase: text, transport: transport)
                // Пробное применение в памяти, секреты в Keychain не пишутся
                let (_, report) = try SyncMerge.apply(bundle, to: store.snapshot, secrets: MemorySecrets())
                pending = PendingImport(bundle: bundle, report: report)
            } catch {
                message = error.localizedDescription
            }
            busy = false
        }
    }

    @MainActor private func apply(_ p: PendingImport) {
        do {
            let (snap, report) = try SyncMerge.apply(p.bundle, to: store.snapshot, secrets: store.secrets)
            store.replace(snap)
            phrase = ""
            message = "Готово. Хостов: +\(report.hosts.added), обновлено \(report.hosts.updated). Ключей: +\(report.keys.added)"
        } catch {
            message = error.localizedDescription
        }
    }

    @MainActor private func send() {
        busy = true
        message = nil
        sentPhrase = nil
        let serverText = server
        Task { @MainActor in
            do {
                let transport = try NtfyTransport(server: serverText)
                let (bundle, info) = SyncMerge.export(store.snapshot, secrets: store.secrets)
                sentPhrase = try await SyncClient.send(bundle, transport: transport)
                message = "Отправлено: хостов \(info.hosts), ключей \(info.keys)"
                    + (info.skippedKeys > 0 ? ". Ключей без секрета пропущено: \(info.skippedKeys)" : "")
            } catch {
                message = error.localizedDescription
            }
            busy = false
        }
    }
}
