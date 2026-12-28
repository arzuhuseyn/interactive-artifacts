import SwiftUI

enum Palette {
    static let ink = Color(red: 0.045, green: 0.05, blue: 0.083)
    static let mint = Color(red: 0.47, green: 0.97, blue: 0.83)
    static let violet = Color(red: 0.68, green: 0.57, blue: 1)
}

struct PlayerBackdrop: View {
    var home = false
    var body: some View {
        ZStack {
            if home {
                Color(white: 0.085)
                Canvas { ctx, size in
                    var dots = Path()
                    for x in stride(from: 10.0, to: size.width, by: 22) {
                        for y in stride(from: 10.0, to: size.height, by: 22) {
                            dots.addEllipse(in: CGRect(x: x, y: y, width: 1.5, height: 1.5))
                        }
                    }
                    ctx.fill(dots, with: .radialGradient(Gradient(colors: [
                        .clear, .white.opacity(0.13)
                    ]), center: CGPoint(x: size.width / 2, y: size.height / 2),
                       startRadius: 156, endRadius: 340))
                }
            } else {
                Palette.ink
                RadialGradient(colors: [Palette.violet.opacity(0.105), .clear],
                               center: .topLeading, startRadius: 0, endRadius: 620)
                RadialGradient(colors: [Palette.mint.opacity(0.06), .clear],
                               center: .bottomTrailing, startRadius: 0, endRadius: 580)
            }
        }.ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    }
}

extension View {
    func glassPanel(_ radius: CGFloat = 22) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return background {
            shape.fill(.ultraThinMaterial).opacity(0.54)
            shape.fill(LinearGradient(colors: [.white.opacity(0.08), Palette.violet.opacity(0.035), Palette.mint.opacity(0.045)],
                                      startPoint: .topLeading, endPoint: .bottomTrailing))
        }
            .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.23), .white.opacity(0.06)],
                                                       startPoint: .topLeading, endPoint: .bottomTrailing)))
            .shadow(color: .black.opacity(0.12), radius: 16, y: 6)
    }
}

struct PlayerButton: ButtonStyle {
    var primary = false
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        ButtonSurface(configuration: configuration, primary: primary, compact: compact)
    }

    private struct ButtonSurface: View {
        let configuration: ButtonStyleConfiguration
        let primary: Bool
        let compact: Bool
        @State private var hovering = false
        @Environment(\.isEnabled) var enabled
        @Environment(\.accessibilityReduceMotion) var reduceMotion

        var body: some View {
            configuration.label
                .font(.system(size: compact ? 13 : 14, weight: .semibold))
                .lineLimit(1).padding(.horizontal, compact ? 11 : 18)
                .frame(minHeight: compact ? 34 : 43)
                .foregroundStyle(primary ? Palette.ink : Color.white)
                .background {
                    Capsule().fill(primary ? Palette.mint : Color.white.opacity(hovering ? 0.15 : 0.075))
                    Capsule().stroke(.white.opacity(hovering ? 0.32 : 0.14), lineWidth: 1)
                }
                .clipShape(Capsule()).contentShape(Capsule())
                .brightness(hovering && primary ? 0.08 : 0)
                .opacity(enabled ? (configuration.isPressed ? 0.7 : 1) : 0.42)
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
                .onHover { hovering = $0 }
                .animation(reduceMotion ? nil : .easeOut(duration: 0.13), value: hovering)
        }
    }
}

struct HomeView: View {
    let open: () -> Void
    let folder: () -> Void
    let targeted: Bool

    var body: some View {
        VStack(spacing: 0) {
            Canvas { context, size in
                context.withCGContext { ctx in
                    ctx.scaleBy(x: size.width / 100, y: size.height / 100)
                    Brand.draw(in: ctx, tile: false)
                }
            }
            .frame(width: 118, height: 118).accessibilityHidden(true)
            Text("IA Player").font(.system(size: 42, weight: .bold)).tracking(-1.5)
            Text(targeted ? "Release to open" : "Drop an .ia file or folder here")
                .font(.system(size: 15)).foregroundStyle(.white.opacity(0.68)).padding(.top, 7)
            VStack(spacing: 10) {
                Button(action: open) { actionLabel("Open File", "doc", "⌘O") }
                    .buttonStyle(HomeButton(primary: true)).keyboardShortcut("o")
                Button(action: folder) { actionLabel("Open Folder", "folder", "⇧⌘O") }
                    .buttonStyle(HomeButton(primary: false)).keyboardShortcut("o", modifiers: [.command, .shift])
            }.frame(width: 278).padding(.top, 32)
        }
        .padding(40)
        .overlay(RoundedRectangle(cornerRadius: 24)
            .strokeBorder(Palette.mint.opacity(targeted ? 1 : 0), style: StrokeStyle(lineWidth: 2, dash: [6, 6])))
    }

    private func actionLabel(_ title: String, _ symbol: String, _ shortcut: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: symbol).frame(width: 18).accessibilityHidden(true)
            Text(title)
            Spacer()
            Text(shortcut).font(.system(size: 13, weight: .medium)).opacity(0.68).accessibilityHidden(true)
        }
    }

    private struct HomeButton: ButtonStyle {
        let primary: Bool
        @State private var hovering = false

        func makeBody(configuration: Configuration) -> some View {
            let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
            configuration.label
                .font(.system(size: 15, weight: .semibold))
                .padding(.horizontal, 17).frame(height: 48)
                .foregroundStyle(primary ? Palette.ink : Color.white)
                .background(primary ? Palette.mint : Color(white: 0.16), in: shape)
                .overlay(shape.strokeBorder(.white.opacity(0.11)))
                .contentShape(shape)
                .brightness(configuration.isPressed ? -0.08 : hovering ? 0.065 : 0)
                .onHover { hovering = $0 }
        }
    }
}

struct CanvasButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Item(configuration: configuration)
    }
    private struct Item: View {
        let configuration: ButtonStyleConfiguration
        @State var hover = false
        @Environment(\.isEnabled) var enabled
        var body: some View {
            configuration.label
                .frame(minWidth:26,minHeight:24)
                .contentShape(Rectangle())
                .background(.white.opacity(configuration.isPressed ? 0.21 : hover && enabled ? 0.12 : 0),in:Capsule())
                .opacity(enabled ? 1 : 0.34)
                .onHover { hover = $0 }
        }
    }
}

// Measure each end independently so asymmetrical controls never move the
// title off the window center. Only the title compresses in compact windows.
struct NavigationRow: Layout {
    func sizeThatFits(proposal:ProposedViewSize,subviews:Subviews,cache:inout ()) -> CGSize {
        CGSize(width:proposal.width ?? 480,height:proposal.height ?? 28)
    }
    func placeSubviews(in bounds:CGRect,proposal:ProposedViewSize,subviews:Subviews,cache:inout ()) {
        guard subviews.count == 3 else { return }
        let left = subviews[0], title = subviews[1], right = subviews[2]
        let side = max(left.sizeThatFits(.unspecified).width,right.sizeThatFits(.unspecified).width)
        let center = CGPoint(x:bounds.midX,y:bounds.midY)
        left.place(at:CGPoint(x:bounds.minX,y:center.y),anchor:.leading,proposal:.unspecified)
        right.place(at:CGPoint(x:bounds.maxX,y:center.y),anchor:.trailing,proposal:.unspecified)
        title.place(at:center,anchor:.center,proposal:ProposedViewSize(
            width:max(0,bounds.width-2*(side+6)),height:bounds.height))
    }
}

struct NavigationMetrics: Equatable {
    var height: CGFloat = 28
    var leading: CGFloat = 73
}

// Keep the native traffic lights and restore them when leaving the canvas.
struct WindowButtons: NSViewRepresentable {
    let visible: Bool
    @Binding var atEdge: Bool
    @Binding var metrics: NavigationMetrics
    final class Host: NSView {
        var shown = true
        var edge: Binding<Bool>?
        var metrics: Binding<NavigationMetrics>?
        override func layout() {
            super.layout()
            measure()
        }
        func measure() {
            guard let window, bounds.width > 0, let metrics else { return }
            var next = NavigationMetrics()
            if window.styleMask.contains(.fullScreen) {
                next.leading = 8
                next.height = 32
            } else if let button = window.standardWindowButton(.zoomButton) {
                let frame = button.convert(button.bounds,to:self)
                guard (12...30).contains(frame.midY) else { return }
                next.height = (frame.midY * 2).rounded()
                next.leading = frame.maxX.rounded(.up) + 12
            }
            guard metrics.wrappedValue != next else { return }
            DispatchQueue.main.async { [weak self] in
                guard let self, self.window != nil, self.metrics?.wrappedValue != next else { return }
                self.metrics?.wrappedValue = next
            }
        }
        private var hideTask: Task<Void,Never>?
        override var isFlipped: Bool { true }
        override func hitTest(_ point: NSPoint) -> NSView? { nil }

        // Track the whole native strip, including the region above the
        // Chromium view. Tracking areas do not intercept artifact clicks.
        override func updateTrackingAreas() {
            super.updateTrackingAreas()
            for area in trackingAreas where area.owner === self { removeTrackingArea(area) }
            let strip = NSRect(x:0,y:0,width:bounds.width,height:min(52,bounds.height))
            guard !strip.isEmpty else { return }
            // The inner boundary also sends an enter event if mouse-move
            // events are coalesced or intercepted by the title bar.
            addTrackingArea(NSTrackingArea(rect:NSRect(x:0,y:0,width:strip.width,height:min(32,strip.height)),
                options:[.activeAlways,.mouseEnteredAndExited],owner:self,userInfo:nil))
            addTrackingArea(NSTrackingArea(rect:strip,
                options:[.activeAlways,.mouseEnteredAndExited,.mouseMoved],owner:self,userInfo:nil))
        }
        override func mouseEntered(with event:NSEvent) { track(event) }
        override func mouseMoved(with event:NSEvent) { track(event) }
        override func mouseExited(with event:NSEvent) {
            let point = convert(event.locationInWindow,from:nil)
            if !NSRect(x:0,y:0,width:bounds.width,height:52).contains(point) { scheduleHide() }
        }

        private func track(_ event:NSEvent) {
            let point = convert(event.locationInWindow,from:nil)
            guard point.y <= (shown || edge?.wrappedValue == true ? 52 : 32) else { return }
            hideTask?.cancel()
            hideTask = nil
            if edge?.wrappedValue == false { edge?.wrappedValue = true }
        }

        private func scheduleHide() {
            guard edge?.wrappedValue == true, hideTask == nil else { return }
            hideTask = Task { [weak self] in
                try? await Task.sleep(nanoseconds:320_000_000)
                guard !Task.isCancelled else { return }
                self?.hideTask = nil
                self?.edge?.wrappedValue = false
            }
        }

        func detach() {
            hideTask?.cancel()
            hideTask = nil
            apply(true)
        }

        func apply(_ value:Bool) {
            shown = value
            for kind in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton] {
                window?.standardWindowButton(kind)?.isHidden = !value
            }
        }
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            apply(shown)
        }
        override func viewWillMove(toWindow newWindow:NSWindow?) {
            if newWindow == nil { detach() }
            super.viewWillMove(toWindow:newWindow)
        }
    }
    func makeNSView(context:Context) -> Host { Host() }
    func updateNSView(_ view:Host,context:Context) { view.edge = $atEdge; view.metrics = $metrics; view.apply(visible); view.measure() }
    static func dismantleNSView(_ view:Host,coordinator:()) { view.detach() }
}
