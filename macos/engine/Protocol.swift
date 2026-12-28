import Foundation
@objc(IAEngineProtocol) protocol EngineProtocol {
    func launch(reply:@escaping (Int32,FileHandle?) -> Void)
}
