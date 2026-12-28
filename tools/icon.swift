import AppKit


@main struct IconBuilder {
  static func main() throws {
    let output = URL(fileURLWithPath: CommandLine.arguments[1])
    for size in [16, 32, 128, 256, 512] {
      for scale in [1, 2] {
        let n = size * scale
        let image = NSBitmapImageRep(
          bitmapDataPlanes: nil, pixelsWide: n, pixelsHigh: n, bitsPerSample: 8,
          samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
          bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: image)!
        let ctx = NSGraphicsContext.current!.cgContext
        let unit = CGFloat(n) / 100
        ctx.scaleBy(x: unit, y: unit)
        if CommandLine.arguments.contains("--document") {
          ArtifactCover.draw(nil, in: ctx, side: 100)
        } else {
          ctx.translateBy(x: 0, y: 100)
          ctx.scaleBy(x: 1, y: -1)
          Brand.draw(in: ctx, tile: true)
        }
        let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
        try image.representation(using: .png, properties: [:])!.write(
          to: output.appendingPathComponent(name))
      }
    }
  }
}
