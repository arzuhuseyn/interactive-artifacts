import AppKit

// Illustrate verified metadata only. Never load a page or run artifact code.
enum ArtifactCover {
  static func galleryImage(_ model: SceneModel) -> CGImage? {
    guard let ctx = CGContext(data: nil, width: 640, height: 400, bitsPerComponent: 8,
                              bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    draw(model, in: ctx, side: 640, gallery: true)
    return ctx.makeImage()
  }

  static func draw(_ model: SceneModel?, in ctx: CGContext, side: CGFloat, gallery: Bool = false) {
    ctx.saveGState()
    defer { ctx.restoreGState() }
    ctx.scaleBy(x: side / 256, y: side / 256)
    let ink = NSColor(white: 0.095, alpha: 1)
    let mint = NSColor(srgbRed: 0.47, green: 0.97, blue: 0.83, alpha: 1)
    let violet = NSColor(srgbRed: 0.71, green: 0.60, blue: 1, alpha: 1)
    let coral = NSColor(srgbRed: 1, green: 0.49, blue: 0.39, alpha: 1)
    let gold = NSColor(srgbRed: 1, green: 0.86, blue: 0.5, alpha: 1)
    let palette = [mint, violet, coral, gold]
    let height: CGFloat = gallery ? 160 : 256
    if model == nil {
      ctx.translateBy(x: 0, y: 256)
      ctx.scaleBy(x: 2.56, y: -2.56)
      Brand.draw(in: ctx, tile: true)
      return
    }
    guard let document = model?.document else { return }
    let kind = document.scene.display
    let seed = document.title.utf8.reduce(0) { ($0 &* 31 &+ Int($1)) & 65535 }
    func disk(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ color: NSColor) {
      ctx.setFillColor(color.cgColor)
      ctx.fillEllipse(in: CGRect(x: x-r, y: y-r, width: r*2, height: r*2))
    }
    func fill(_ color: NSColor) {
      ctx.setFillColor(color.cgColor)
      ctx.fill(CGRect(x: 0, y: 0, width: 256, height: 160))
    }
    ctx.setFillColor(ink.cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: 256, height: height))
    ctx.saveGState()
    if !gallery { ctx.translateBy(x: 0, y: 48) }
    ctx.clip(to: CGRect(x: 0, y: 0, width: 256, height: 160))
    if let rgba = document.rgba,
       let source = CGDataProvider(data: rgba as CFData),
       let image = CGImage(width: 640, height: 400, bitsPerComponent: 8, bitsPerPixel: 32,
                           bytesPerRow: 2560, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                           bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                           provider: source, decode: nil, shouldInterpolate: true, intent: .defaultIntent) {
      ctx.interpolationQuality = .high
      ctx.draw(image, in: CGRect(x: 0, y: 0, width: 256, height: 160))
    } else {
    switch kind {
    case "bloom":
      fill(violet)
      for i in 0..<8 {
        let angle = CGFloat(i) * .pi / 4
        disk(128 + 42*cos(angle), 80 + 42*sin(angle), 23, ink)
      }
      disk(128, 80, 31, gold)
      disk(128, 80, 12, coral)
    case "gust":
      fill(coral)
      disk(162, 85, 65, gold)
      for (tip, color) in [(CGPoint(x: 30, y: 85), NSColor.white),
                           (CGPoint(x: 95, y: 14), ink)] {
        ctx.move(to: CGPoint(x: 211, y: 135))
        ctx.addLine(to: CGPoint(x: 91, y: 61))
        ctx.addLine(to: tip)
        ctx.setFillColor(color.cgColor)
        ctx.fillPath()
      }
    case "orbit", "solar-system":
      let solar = kind == "solar-system"
      if solar { fill(NSColor(srgbRed: 0.14, green: 0.12, blue: 0.31, alpha: 1)) }
      ctx.translateBy(x: 128, y: 80)
      disk(0, 0, solar ? 34 : 15, solar ? gold : coral)
      for i in 0..<5 {
        ctx.rotate(by: solar ? 0.12 : .pi / 5)
        let r = solar ? CGFloat(56 + 22*i) : 102
        ctx.setStrokeColor((solar ? NSColor.white.withAlphaComponent(0.55) : violet).cgColor)
        ctx.setLineWidth(1.6)
        ctx.strokeEllipse(in: CGRect(x: -r, y: -r/2, width: 2*r, height: r))
        disk(i.isMultiple(of: 2) ? r : -r, 0, 7, palette[i % 4])
      }
    case "shore", "tide", "waves":
      let waves = kind == "waves"
      let sea = NSColor(srgbRed: 0.13, green: 0.25, blue: 0.58, alpha: 1)
      if !waves {
        fill(kind == "shore" ? gold : sea)
        disk(kind == "shore" ? 82 : 170, 99, 40, kind == "shore" ? coral : mint)
      }
      for i in 0..<(waves ? 16 : 4) {
        let y = CGFloat(waves ? 42 + i*5 : 76 - i*22)
        let amp: CGFloat = waves ? 94 : 36
        ctx.move(to: CGPoint(x: 0, y: y))
        ctx.addCurve(to: CGPoint(x: 256, y: y),
                     control1: CGPoint(x: 96, y: y + amp - CGFloat(i)*12),
                     control2: CGPoint(x: 160, y: y - amp + CGFloat(i)*12))
        if waves {
          ctx.setStrokeColor((i < 8 ? mint : violet).cgColor)
          ctx.setLineWidth(2)
          ctx.strokePath()
        } else {
          ctx.addLine(to: CGPoint(x: 256, y: 0))
          ctx.addLine(to: .zero)
          ctx.setFillColor([.white, mint, sea, ink][i].cgColor)
          ctx.fillPath()
        }
      }
    default:
      for row in 0..<4 {
        for col in 0..<6 {
          let x = CGFloat(14 + col*38), y = CGFloat(4 + row*38)
          ctx.setFillColor(palette[(seed + col + 3*row) % 4].cgColor)
          ctx.fill(CGRect(x: x, y: y, width: 38, height: 38))
          if (col + row + seed) % 3 == 0 { disk(x+19, y+19, 13, ink) }
          else { disk(x+19, y+19, 7, palette[(seed + col + row + 1) % 4]) }
        }
      }
    }
    }
    ctx.restoreGState()
    guard !gallery else { return }
    func label(_ value: String, y: CGFloat, size: CGFloat, color: NSColor) {
      let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: size, weight: .bold), .foregroundColor: color]
      let line = CTLineCreateWithAttributedString(NSAttributedString(string: value, attributes: attributes))
      let dots = CTLineCreateWithAttributedString(NSAttributedString(string: "…", attributes: attributes))
      ctx.textMatrix = .identity
      ctx.textPosition = CGPoint(x: 14, y: y)
      CTLineDraw(CTLineCreateTruncatedLine(line, 228, .end, dots) ?? line, ctx)
    }
    label(document.title, y: 221, size: 29, color: .white)
    label(document.scene.output, y: 14, size: 27, color: mint)
  }
}
