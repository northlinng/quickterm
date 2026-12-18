import SwiftUI
import SwiftTerm

private struct TrustRequest: Identifiable {
    let id = UUID()
    let fingerprint: String
    let changed: Bool
    let resume: (Bool) -> Void
}

// Состояние подключения и мост между SSH-сессией и терминалом
@MainActor
final class TerminalModel: ObservableObject {
    enum State: Equatable {
        case idle
        case connecting
        case connected
        case failed(String)
        case closed
    }

    @Published var state: State = .idle
    @Published fileprivate var trust: TrustRequest?

    private let session = SSHSession()
    private weak var terminal: TerminalView?
    private var pending: [[UInt8]] = []

    init() {
        session.onOutput = { [weak self] bytes in
            Task { @MainActor in self?.output(bytes) }
        }
        session.onClose = { [weak self] reason in
            Task { @MainActor in
                guard let self = self else { return }
                if let r = reason, self.state != .closed { self.state = .failed(r) } else if case .connected = self.state { self.state = .closed }
            }
        }
    }

    func attach(_ view: TerminalView) {
        terminal = view
        for chunk in pending { view.feed(byteArray: chunk[...]) }
        pending.removeAll()
    }

    private func output(_ bytes: [UInt8]) {
        if let t = terminal {
            t.feed(byteArray: bytes[...])
        } else {
            pending.append(bytes)
        }
    }

    func send(_ bytes: [UInt8]) { session.send(bytes) }
    func resize(cols: Int, rows: Int) { session.resize(cols: cols, rows: rows) }
    func close() {
        state = .closed
        session.close()
    }

    func connect(host: Host, auth: SSHAuth, store: Store) async {
        state = .connecting
        let knownId = "\(host.host):\(host.displayPort)"
        do {
            try await session.connect(host: host.host, port: host.displayPort, user: host.user, auth: auth,
                                      cols: 80, rows: 24) { [weak self] fingerprint in
                guard let self = self else { return false }
                return await self.decideTrust(fingerprint: fingerprint, knownId: knownId, store: store)
            }
            state = .connected
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private func decideTrust(fingerprint: String, knownId: String, store: Store) async -> Bool {
        let known = store.snapshot.known[knownId]
        if known == fingerprint { return true }
        let ok: Bool = await withCheckedContinuation { cont in
            trust = TrustRequest(fingerprint: fingerprint, changed: known != nil) { answer in cont.resume(returning: answer) }
        }
        if ok { store.setKnown(knownId, fingerprint) }
        return ok
    }

    fileprivate func answerTrust(_ ok: Bool) {
        let t = trust
        trust = nil
        t?.resume(ok)
    }
}

struct TerminalContainer: UIViewRepresentable {
    let model: TerminalModel

    func makeCoordinator() -> Coordinator { Coordinator(model: model) }

    func makeUIView(context: Context) -> TerminalView {
        let view = TerminalView(frame: .zero)
        view.terminalDelegate = context.coordinator
        view.backgroundColor = .black
        model.attach(view)
        return view
    }

    func updateUIView(_ view: TerminalView, context: Context) {
        if !view.isFirstResponder { _ = view.becomeFirstResponder() }
    }

    final class Coordinator: NSObject, TerminalViewDelegate {
        let model: TerminalModel
        init(model: TerminalModel) { self.model = model }

        func send(source: TerminalView, data: ArraySlice<UInt8>) {
            let bytes = Array(data)
            Task { @MainActor in model.send(bytes) }
        }

        func sizeChanged(source: TerminalView, newCols: Int, newRows: Int) {
            Task { @MainActor in model.resize(cols: newCols, rows: newRows) }
        }

        func setTerminalTitle(source: TerminalView, title: String) {}
        func hostCurrentDirectoryUpdate(source: TerminalView, directory: String?) {}
        func scrolled(source: TerminalView, position: Double) {}
        func bell(source: TerminalView) {}
        func iTermContent(source: TerminalView, content: ArraySlice<UInt8>) {}
        func rangeChanged(source: TerminalView, startY: Int, endY: Int) {}

        func requestOpenLink(source: TerminalView, link: String, params: [String: String]) {
            if let url = URL(string: link) { UIApplication.shared.open(url) }
        }

        func clipboardCopy(source: TerminalView, content: Data) {
            UIPasteboard.general.string = String(data: content, encoding: .utf8)
        }
    }
}

struct TerminalScreen: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    let host: Host

    @StateObject private var model = TerminalModel()
    @State private var askPassword = false
    @State private var passwordInput = ""
    @State private var started = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Circle().fill(Color(hex: host.color)).frame(width: 10, height: 10)
                    Text(host.name).font(.headline)
                    Spacer()
                    Button("Закрыть") {
                        model.close()
                        dismiss()
                    }
                    .glassButton()
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                TerminalContainer(model: model)
            }
            statusOverlay
        }
        .preferredColorScheme(.dark)
        .task { start() }
        .alert("Пароль", isPresented: $askPassword) {
            SecureField("Пароль", text: $passwordInput)
            Button("Войти") { launch(.password(passwordInput)) }
            Button("Отмена", role: .cancel) { dismiss() }
        } message: {
            Text("\(host.user)@\(host.host)")
        }
        .alert(model.trust?.changed == true ? "Ключ сервера изменился!" : "Новый сервер",
               isPresented: Binding(get: { model.trust != nil }, set: { _ in })) {
            Button("Доверять", role: model.trust?.changed == true ? .destructive : nil) { model.answerTrust(true) }
            Button("Отмена", role: .cancel) { model.answerTrust(false) }
        } message: {
            Text("\(host.host):\(host.displayPort)\n\(model.trust?.fingerprint ?? "")")
        }
    }

    @ViewBuilder
    private var statusOverlay: some View {
        switch model.state {
        case .connecting:
            ProgressView("Подключаюсь…")
                .padding(24)
                .glassCard(cornerRadius: 20)
        case .failed(let text):
            VStack(spacing: 12) {
                Text("Не получилось").font(.headline)
                Text(text).multilineTextAlignment(.center)
                Button("Закрыть") { dismiss() }.glassButton(prominent: true)
            }
            .padding(24)
            .glassCard(cornerRadius: 24)
            .padding(24)
        case .closed:
            VStack(spacing: 12) {
                Text("Соединение закрыто")
                Button("Закрыть") { dismiss() }.glassButton(prominent: true)
            }
            .padding(24)
            .glassCard(cornerRadius: 24)
        default:
            EmptyView()
        }
    }

    private func start() {
        guard !started else { return }
        started = true
        if let keyId = host.keyId, !keyId.isEmpty {
            guard let pem = store.secrets.get("key:" + keyId) else {
                model.state = .failed("Ключ не найден на этом устройстве. Синхронизируй ещё раз.")
                return
            }
            do {
                launch(.key(try OpenSSHKey.parse(pem)))
            } catch {
                model.state = .failed(error.localizedDescription)
            }
        } else if let password = store.secrets.get("host:" + host.id), !password.isEmpty {
            launch(.password(password))
        } else {
            askPassword = true
        }
    }

    private func launch(_ auth: SSHAuth) {
        Task { await model.connect(host: host, auth: auth, store: store) }
    }
}
