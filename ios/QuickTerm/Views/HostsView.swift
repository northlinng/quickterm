import SwiftUI

private struct HostGroup: Identifiable {
    let name: String
    let hosts: [Host]
    var id: String { name }
}

struct HostsView: View {
    @EnvironmentObject var store: Store
    @State private var showSync = false

    private var groups: [HostGroup] {
        var dict: [String: [Host]] = [:]
        for h in store.snapshot.hosts {
            let g = (h.group ?? "").isEmpty ? "Без группы" : (h.group ?? "")
            dict[g, default: []].append(h)
        }
        return dict.keys.sorted().map { HostGroup(name: $0, hosts: dict[$0] ?? []) }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground()
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        ForEach(groups) { group in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(group.name.uppercased())
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.secondary)
                                    .padding(.leading, 6)
                                GlassGroup(spacing: 10) {
                                    VStack(spacing: 10) {
                                        ForEach(group.hosts) { host in
                                            NavigationLink {
                                                HostDetailView(hostId: host.id)
                                            } label: {
                                                HostRow(host: host)
                                                    .padding(14)
                                                    .frame(maxWidth: .infinity, alignment: .leading)
                                                    .glassCard(cornerRadius: 20, interactive: true)
                                            }
                                            .buttonStyle(.plain)
                                            .contextMenu {
                                                Button("Удалить", role: .destructive) { store.deleteHost(host.id) }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    .padding(16)
                }
                if store.snapshot.hosts.isEmpty {
                    ContentUnavailableView {
                        Label("Пока пусто", systemImage: "server.rack")
                    } description: {
                        Text("Перенеси хосты с компьютера: открой синхронизацию и введи фразу из десктопного QuickTerm.")
                    } actions: {
                        Button("Синхронизация") { showSync = true }
                            .glassButton(prominent: true)
                    }
                }
            }
            .navigationTitle("Хосты")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showSync = true
                    } label: {
                        Image(systemName: "arrow.triangle.2.circlepath")
                    }
                    .accessibilityLabel("Синхронизация")
                }
            }
            .sheet(isPresented: $showSync) {
                SyncView()
                    .environmentObject(store)
            }
        }
    }
}

struct HostRow: View {
    let host: Host

    var body: some View {
        HStack(spacing: 12) {
            Circle()
                .fill(Color(hex: host.color))
                .frame(width: 12, height: 12)
            VStack(alignment: .leading, spacing: 2) {
                Text(host.name).font(.body.weight(.semibold))
                Text("\(host.user)@\(host.host):\(host.displayPort)")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.tertiary)
        }
    }
}

private struct InfoRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(.secondary)
            Spacer(minLength: 12)
            Text(value).multilineTextAlignment(.trailing)
        }
    }
}

struct HostDetailView: View {
    @EnvironmentObject var store: Store
    let hostId: String
    @State private var showTerminal = false

    private var host: Host? { store.snapshot.hosts.first { $0.id == hostId } }

    private func auth(_ h: Host) -> String {
        if let keyId = h.keyId, !keyId.isEmpty {
            let name = store.snapshot.keys.first { $0.id == keyId }?.name ?? "ключ из связки"
            return "Ключ: \(name)"
        }
        return store.secrets.get("host:" + h.id) != nil ? "Пароль сохранён" : "Не указан"
    }

    var body: some View {
        ZStack {
            AppBackground()
            if let h = host {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        GlassSection("Подключение") {
                            InfoRow(label: "Название", value: h.name)
                            InfoRow(label: "Адрес", value: "\(h.host):\(h.displayPort)")
                            InfoRow(label: "Пользователь", value: h.user)
                            InfoRow(label: "Вход", value: auth(h))
                            if let g = h.group, !g.isEmpty { InfoRow(label: "Группа", value: g) }
                            if let t = h.tags, !t.isEmpty { InfoRow(label: "Теги", value: t) }
                        }
                        GlassSection("Действия", footer: "Ключи RSA и ключи с паролем в iOS-версии пока не поддерживаются: используй ed25519 без пароля.") {
                            Button("Подключиться") { showTerminal = true }
                                .glassButton(prominent: true)
                            Button("Скопировать команду ssh") {
                                let port = h.displayPort == 22 ? "" : " -p \(h.displayPort)"
                                UIPasteboard.general.string = "ssh \(h.user)@\(h.host)\(port)"
                            }
                            .glassButton()
                        }
                    }
                    .padding(16)
                }
                .navigationTitle(h.name)
                .navigationBarTitleDisplayMode(.inline)
                .fullScreenCover(isPresented: $showTerminal) {
                    TerminalScreen(host: h)
                        .environmentObject(store)
                }
            } else {
                Text("Хост удалён")
            }
        }
    }
}
