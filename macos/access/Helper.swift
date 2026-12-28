import AppKit
import AVFoundation
import CoreImage
import Network

// A private bundled XPC service. Require the enclosing app as the caller.
@main
final class Helper: NSObject, NSXPCListenerDelegate, AccessProtocol {
    static let service = Helper()
    static func main() {
        let listener = NSXPCListener.service()
        listener.delegate = service
        listener.resume()
    }

    func listener(_ listener:NSXPCListener, shouldAcceptNewConnection peer:NSXPCConnection) -> Bool {
        let parent = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        guard let app = NSRunningApplication(processIdentifier:peer.processIdentifier),
              app.bundleURL?.standardizedFileURL.path == parent.standardizedFileURL.path else { return false }
        peer.exportedInterface = NSXPCInterface(with:AccessProtocol.self)
        peer.exportedObject = self
        peer.resume()
        return true
    }

    func perform(_ operation:String, value:String, reply:@escaping (String?) -> Void) {
        let work = Task {
            let result = await Self.serve(operation,value)
            reply(result)
        }
        NSXPCConnection.current()?.invalidationHandler = { work.cancel() }
    }

    static func serve(_ operation:String, _ argument:String) async -> String? {
        var value: String?
        switch operation {
        case "network.get":
            if let url = AccessURL.parse(argument) { value = await WebRequest.fetch(url) }
        case "camera.photo":
            if await AVCaptureDevice.requestAccess(for:.video), !Task.isCancelled {
                let capture = Camera()
                value = capture.photo()
            }
        case "microphone.clip":
            if await AVCaptureDevice.requestAccess(for:.audio), !Task.isCancelled { value = try? await record() }
        default: break
        }
        return value
    }

    static func record() async throws -> String? {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".m4a")
        defer { try? FileManager.default.removeItem(at:url) }
        let recorder = try AVAudioRecorder(url:url,settings:[
            AVFormatIDKey:kAudioFormatMPEG4AAC, AVSampleRateKey:16000,
            AVNumberOfChannelsKey:1, AVEncoderBitRateKey:32000])
        guard recorder.record(forDuration:2) else { return nil }
        try await Task.sleep(nanoseconds:2_100_000_000)
        recorder.stop()
        let bytes = try Data(contentsOf:url)
        guard bytes.count <= 44000 else { return nil }
        return "data:audio/mp4;base64," + bytes.base64EncodedString()
    }
}

final class Camera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    private let ready = DispatchSemaphore(value:0)
    private var frame: CVPixelBuffer?
    func photo() -> String? {
        let session = AVCaptureSession()
        let output = AVCaptureVideoDataOutput()
        guard let device = AVCaptureDevice.default(for:.video),
              let input = try? AVCaptureDeviceInput(device:device), session.canAddInput(input) else { return nil }
        session.addInput(input)
        guard session.canAddOutput(output) else { return nil }
        session.addOutput(output)
        output.setSampleBufferDelegate(self,queue:DispatchQueue(label:"ia.photo"))
        session.startRunning()
        let captured = ready.wait(timeout:.now()+5)
        session.stopRunning()
        guard captured == .success, let frame else { return nil }
        let image = CIImage(cvPixelBuffer:frame)
        let scale = min(1,320/max(image.extent.width,image.extent.height))
        let thumbnail = image.transformed(by:CGAffineTransform(scaleX:scale,y:scale))
        guard let data = CIContext().jpegRepresentation(of:thumbnail,colorSpace:CGColorSpaceCreateDeviceRGB(),
            options:[kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption:0.6]),data.count <= 44000 else { return nil }
        return "data:image/jpeg;base64," + data.base64EncodedString()
    }
    func captureOutput(_ output: AVCaptureOutput,didOutput sample: CMSampleBuffer,from connection: AVCaptureConnection) {
        if frame == nil, let buffer = CMSampleBufferGetImageBuffer(sample) { frame = buffer; ready.signal() }
    }
}
