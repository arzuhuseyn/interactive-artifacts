import CoreGraphics

// Shared vector artwork. Coordinates run from 0 to 100, with y increasing down.
enum Brand {
    static func draw(in ctx: CGContext, tile: Bool) {
        func rounded(_ rect: CGRect, _ radius: CGFloat, _ color: CGColor) {
            ctx.setFillColor(color)
            ctx.addPath(CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil))
            ctx.fillPath()
        }
        ctx.saveGState()
        defer { ctx.restoreGState() }
        if tile {
            rounded(CGRect(x: 6, y: 6, width: 88, height: 88), 21, CGColor(gray: 0.095, alpha: 1))
        }
        rounded(CGRect(x: 20, y: 22, width: 16, height: 16), 8,
                CGColor(red: 1, green: 0.44, blue: 0.34, alpha: 1))
        rounded(CGRect(x: 20, y: 42, width: 16, height: 36), 8,
                CGColor(red: 0.68, green: 0.58, blue: 1, alpha: 1))
        let mint = CGColor(red: 0.47, green: 0.97, blue: 0.83, alpha: 1)
        rounded(CGRect(x: 40, y: 38, width: 40, height: 40), 20, mint)
        rounded(CGRect(x: 66, y: 54, width: 14, height: 24), 7, mint)
        if tile { ctx.setFillColor(CGColor(gray: 0.095, alpha: 1)) }
        else { ctx.setBlendMode(.clear) }
        ctx.move(to: CGPoint(x: 55, y: 50))
        ctx.addLine(to: CGPoint(x: 68, y: 58))
        ctx.addLine(to: CGPoint(x: 55, y: 66))
        ctx.closePath()
        ctx.fillPath()
    }
}
