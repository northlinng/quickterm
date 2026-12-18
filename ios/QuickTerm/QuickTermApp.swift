import SwiftUI

@main
struct QuickTermApp: App {
    @StateObject private var store = Store()

    var body: some Scene {
        WindowGroup {
            HostsView()
                .environmentObject(store)
                .preferredColorScheme(.dark)
        }
    }
}
