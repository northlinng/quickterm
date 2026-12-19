import SwiftUI

// Liquid Glass на iOS 26 и новее. На старых системах вместо него обычный материал.
// API: glassEffect, GlassEffectContainer и buttonStyle(.glass), Apple Developer Documentation.

@available(iOS 26, *)
private func makeGlass(tint: Color?, interactive: Bool) -> Glass {
    var g = Glass.regular
    if let t = tint { g = g.tint(t) }
    if interactive { g = g.interactive() }
    return g
}

extension View {
    @ViewBuilder
    func glassCard(cornerRadius: CGFloat = 22, tint: Color? = nil, interactive: Bool = false) -> some View {
        if #available(iOS 26, *) {
            self.glassEffect(makeGlass(tint: tint, interactive: interactive), in: .rect(cornerRadius: cornerRadius))
        } else {
            self.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        }
    }

    @ViewBuilder
    func glassButton(prominent: Bool = false) -> some View {
        if #available(iOS 26, *) {
            if prominent {
                self.buttonStyle(.borderedProminent)
            } else {
                self.buttonStyle(.glass)
            }
        } else {
            if prominent {
                self.buttonStyle(.borderedProminent)
            } else {
                self.buttonStyle(.bordered)
            }
        }
    }
}

// Несколько стеклянных элементов рядом рисуются в одном контейнере: так быстрее и они красиво сливаются
struct GlassGroup<Content: View>: View {
    let spacing: CGFloat
    let content: () -> Content

    init(spacing: CGFloat = 12, @ViewBuilder content: @escaping () -> Content) {
        self.spacing = spacing
        self.content = content
    }

    var body: some View {
        if #available(iOS 26, *) {
            GlassEffectContainer(spacing: spacing) { content() }
        } else {
            content()
        }
    }
}

// Фон с цветными пятнами: стеклу нужно, что преломлять
struct AppBackground: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: "#0b1020"), Color(hex: "#1b1442")],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            Circle()
                .fill(Color(hex: "#9ebefc").opacity(0.35))
                .frame(width: 320, height: 320)
                .blur(radius: 90)
                .offset(x: -120, y: -260)
            Circle()
                .fill(Color(hex: "#8a6ee0").opacity(0.35))
                .frame(width: 360, height: 360)
                .blur(radius: 100)
                .offset(x: 140, y: 280)
        }
        .ignoresSafeArea()
    }
}

// Секция со стеклянной карточкой, заголовком и подписью
struct GlassSection<Content: View>: View {
    let title: String
    let footer: String?
    let content: () -> Content

    init(_ title: String, footer: String? = nil, @ViewBuilder content: @escaping () -> Content) {
        self.title = title
        self.footer = footer
        self.content = content
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.headline)
                .padding(.leading, 6)
            VStack(alignment: .leading, spacing: 12) {
                content()
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .glassCard(cornerRadius: 22)
            if let f = footer {
                Text(f)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 6)
            }
        }
    }
}
