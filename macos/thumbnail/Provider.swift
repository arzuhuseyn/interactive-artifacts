import QuickLookThumbnailing

@objc(IAThumbnailProvider)
final class IAThumbnailProvider: QLThumbnailProvider {
  override func provideThumbnail(
    for request: QLFileThumbnailRequest,
    _ handler: @escaping (QLThumbnailReply?, Error?) -> Void
  ) {
    do {
      let bytes = try SceneSnapshot.read(request.fileURL)
      var reply = Data(count: SceneModel.maxReply)
      let length = bytes.withUnsafeBytes { input in
        reply.withUnsafeMutableBytes { output in
          ia_thumbnail_scene(input.baseAddress, input.count, output.baseAddress, output.count)
        }
      }
      guard length > 0, length <= reply.count else { throw ImportFailure.invalid }
      let model = try SceneSnapshot(bytes: bytes, reply: reply.prefix(length)).scene
      let side = min(request.maximumSize.width, request.maximumSize.height, 1024)
      let size = CGSize(width: side, height: side)
      handler(
        QLThumbnailReply(
          contextSize: size,
          drawing: { context in
            // Quick Look can supply unscaled pixel coordinates on Retina displays.
            let bounds = context.boundingBoxOfClipPath
            context.translateBy(x: bounds.minX, y: bounds.minY)
            ArtifactCover.draw(model, in: context, side: min(bounds.width, bounds.height))
            return true
          }), nil)
    } catch {
      handler(nil, error)
    }
  }
}
