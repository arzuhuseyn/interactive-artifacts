import AppKit
import QuickLookThumbnailing
import UniformTypeIdentifiers

@main
struct CheckThumbnail {
  static func main() async {
    do {
      var images = Set<Data>()
      // Give Quick Look fresh URLs so previously cached thumbnails cannot pass.
      let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
      defer { try? FileManager.default.removeItem(at: directory) }
      for name in CommandLine.arguments.dropFirst() {
        let source = URL(fileURLWithPath: name)
        let url = directory.appendingPathComponent(source.lastPathComponent)
        try FileManager.default.copyItem(at: source, to: url)
        let type = try url.resourceValues(forKeys: [.contentTypeKey]).contentType
        guard type?.identifier == "local.ia.interactive-artifact" else {
          throw CocoaError(.fileReadUnknown)
        }
        for scale in [1, 2] {
          let request = QLThumbnailGenerator.Request(
            fileAt: url, size: CGSize(width: 256, height: 256),
            scale: CGFloat(scale), representationTypes: .thumbnail)
          let reply = try await QLThumbnailGenerator.shared.generateBestRepresentation(for: request)
          let bitmap = NSBitmapImageRep(cgImage: reply.cgImage)
          let png = bitmap.representation(using: .png, properties: [:])!
          let edge = 256 * scale
          guard reply.type == .thumbnail, bitmap.pixelsWide == edge, bitmap.pixelsHigh == edge,
                images.insert(png).inserted else { throw CocoaError(.fileReadCorruptFile) }
          for x in [4, edge - 5] {
            for y in [4, edge - 5] {
              guard let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.deviceRGB),
                    color.alphaComponent > 0.99, color.brightnessComponent < 0.3 else {
                print("Missing cover background at", x, y)
                throw CocoaError(.fileReadCorruptFile)
              }
            }
          }
          try png.write(to: URL(fileURLWithPath: ".build/\(url.lastPathComponent)@\(scale)x.thumb.png"))
          print("PASS Quick Look", url.lastPathComponent, reply.cgImage.width)
        }
      }
    } catch {
      print("Quick Look check failed:", error)
      exit(1)
    }
  }
}
