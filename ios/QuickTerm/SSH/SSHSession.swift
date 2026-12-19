import Foundation
import CryptoKit
import NIOCore
import NIOPosix
import NIOSSH

enum SSHAuth {
    case password(String)
    case key(ParsedKey)
}

// Один раз предлагает серверу пароль или ключ, повторно не пытается
private final class AuthDelegate: NIOSSHClientUserAuthenticationDelegate {
    private let username: String
    private let auth: SSHAuth
    private var tried = false

    init(username: String, auth: SSHAuth) {
        self.username = username
        self.auth = auth
    }

    func nextAuthenticationType(availableMethods: NIOSSHAvailableUserAuthenticationMethods,
                                nextChallengePromise: EventLoopPromise<NIOSSHUserAuthenticationOffer?>) {
        if tried {
            nextChallengePromise.succeed(nil)
            return
        }
        tried = true
        switch auth {
        case .password(let password):
            guard availableMethods.contains(.password) else {
                nextChallengePromise.succeed(nil)
                return
            }
            nextChallengePromise.succeed(NIOSSHUserAuthenticationOffer(
                username: username, serviceName: "", offer: .password(.init(password: password))))
        case .key(let parsed):
            guard availableMethods.contains(.publicKey) else {
                nextChallengePromise.succeed(nil)
                return
            }
            let key: NIOSSHPrivateKey
            switch parsed {
            case .ed25519(let k): key = NIOSSHPrivateKey(ed25519Key: k)
            case .p256(let k): key = NIOSSHPrivateKey(p256Key: k)
            }
            nextChallengePromise.succeed(NIOSSHUserAuthenticationOffer(
                username: username, serviceName: "", offer: .privateKey(.init(privateKey: key))))
        }
    }
}

// Отпечаток считается так же, как в десктопной версии: SHA256 от бинарного ключа сервера, base64 с паддингом
private final class HostKeyDelegate: NIOSSHClientServerAuthenticationDelegate {
    private let decide: (String) async -> Bool

    init(decide: @escaping (String) async -> Bool) {
        self.decide = decide
    }

    func validateHostKey(hostKey: NIOSSHPublicKey, validationCompletePromise: EventLoopPromise<Void>) {
        let line = String(openSSHPublicKey: hostKey)
        let parts = line.split(separator: " ")
        guard parts.count >= 2, let blob = Data(base64Encoded: String(parts[1])) else {
            validationCompletePromise.fail(SyncError("Не удалось прочитать ключ сервера"))
            return
        }
        let fingerprint = "SHA256:" + Data(SHA256.hash(data: blob)).base64EncodedString()
        let decide = self.decide
        Task {
            if await decide(fingerprint) {
                validationCompletePromise.succeed(())
            } else {
                validationCompletePromise.fail(SyncError("Ключ сервера не принят"))
            }
        }
    }
}

private final class ShellHandler: ChannelInboundHandler {
    typealias InboundIn = SSHChannelData

    private let onData: ([UInt8]) -> Void
    private let onClose: (String?) -> Void

    init(onData: @escaping ([UInt8]) -> Void, onClose: @escaping (String?) -> Void) {
        self.onData = onData
        self.onClose = onClose
    }

    func channelRead(context: ChannelHandlerContext, data: NIOAny) {
        let message = unwrapInboundIn(data)
        guard case .byteBuffer(let buffer) = message.data else { return }
        switch message.type {
        case .channel, .stdErr:
            onData(Array(buffer.readableBytesView))
        default:
            break
        }
    }

    func channelInactive(context: ChannelHandlerContext) {
        onClose(nil)
        context.fireChannelInactive()
    }

    func errorCaught(context: ChannelHandlerContext, error: Error) {
        onClose(error.localizedDescription)
        context.close(promise: nil)
    }
}

// Сессия: подключение, оболочка с псевдотерминалом, ввод, изменение размера, закрытие
final class SSHSession {
    var onOutput: (([UInt8]) -> Void)?
    var onClose: ((String?) -> Void)?

    private let group = MultiThreadedEventLoopGroup(numberOfThreads: 1)
    private var connection: Channel?
    private var shell: Channel?
    private var closed = false

    func connect(host: String, port: Int, user: String, auth: SSHAuth, cols: Int, rows: Int,
                 trust: @escaping (String) async -> Bool) async throws {
        let bootstrap = ClientBootstrap(group: group)
            .channelInitializer { channel in
                channel.pipeline.addHandlers([
                    NIOSSHHandler(
                        role: .client(.init(
                            userAuthDelegate: AuthDelegate(username: user, auth: auth),
                            serverAuthDelegate: HostKeyDelegate(decide: trust))),
                        allocator: channel.allocator,
                        inboundChildChannelInitializer: nil),
                ])
            }
            .channelOption(ChannelOptions.socket(SocketOptionLevel(IPPROTO_TCP), TCP_NODELAY), value: 1)
            .connectTimeout(.seconds(15))

        let channel: Channel
        do {
            channel = try await bootstrap.connect(host: host, port: port).get()
        } catch {
            throw SyncError("Не удалось подключиться к \(host):\(port)")
        }
        connection = channel

        let handler = ShellHandler(
            onData: { [weak self] bytes in self?.onOutput?(bytes) },
            onClose: { [weak self] reason in self?.finish(reason) })

        let child: Channel
        do {
            child = try await channel.pipeline.handler(type: NIOSSHHandler.self).flatMap { ssh -> EventLoopFuture<Channel> in
                let promise = channel.eventLoop.makePromise(of: Channel.self)
                ssh.createChannel(promise) { child, type in
                    guard case .session = type else {
                        return channel.eventLoop.makeFailedFuture(SyncError("Неверный тип канала"))
                    }
                    return child.pipeline.addHandler(handler)
                }
                return promise.futureResult
            }.get()
        } catch {
            close()
            throw SyncError("Не удалось войти: проверь логин, пароль или ключ")
        }
        shell = child

        do {
            try await child.triggerUserOutboundEvent(SSHChannelRequestEvent.PseudoTerminalRequest(
                wantReply: true, term: "xterm-256color",
                terminalCharacterWidth: cols, terminalRowHeight: rows,
                terminalPixelWidth: 0, terminalPixelHeight: 0,
                terminalModes: SSHTerminalModes([:]))).get()
            try await child.triggerUserOutboundEvent(SSHChannelRequestEvent.ShellRequest(wantReply: true)).get()
        } catch {
            close()
            throw SyncError("Сервер не открыл оболочку")
        }
    }

    func send(_ bytes: [UInt8]) {
        guard let channel = shell, !bytes.isEmpty else { return }
        var buffer = channel.allocator.buffer(capacity: bytes.count)
        buffer.writeBytes(bytes)
        channel.writeAndFlush(SSHChannelData(type: .channel, data: .byteBuffer(buffer)), promise: nil)
    }

    func resize(cols: Int, rows: Int) {
        guard let channel = shell else { return }
        channel.triggerUserOutboundEvent(SSHChannelRequestEvent.WindowChangeRequest(
            terminalCharacterWidth: cols, terminalRowHeight: rows,
            terminalPixelWidth: 0, terminalPixelHeight: 0), promise: nil)
    }

    func close() {
        finish(nil)
    }

    private func finish(_ reason: String?) {
        if closed { return }
        closed = true
        connection?.close(promise: nil)
        group.shutdownGracefully { _ in }
        onClose?(reason)
    }
}
