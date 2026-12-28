import Foundation
import JavaScriptCore
import Darwin

@main
struct Worker {
    static func main() throws {
        // Independent limits still apply if the supervisor disappears.
        alarm(3)
        var budget = rlimit(rlim_cur: 2, rlim_max: 2)
        guard setrlimit(RLIMIT_CPU, &budget) == 0 else { exit(70) }
        let input = FileHandle.standardInput.readData(ofLength: Wire.maxBytes + 1)
        guard input.count <= Wire.maxBytes else { exit(64) }
        #if AUDIT
        if let message = String(data: input, encoding: .utf8), message.hasPrefix("audit:") {
            try testWorker(message)
            return
        }
        #endif
        guard let request = try? JSONDecoder().decode(Calculation.self, from: input),
              request.valid, let bytes = samples[request.example.rawValue]?["main.js"],
              let source = String(data: bytes, encoding: .utf8), let context = JSContext() else { exit(64) }

        // Only plain string values cross into JS. No native object, URL loader or callback.
        context.setObject(request.first, forKeyedSubscript: "inputA" as NSString)
        context.setObject(request.second, forKeyedSubscript: "inputB" as NSString)
        let adapter = """
        const outputField = {textContent:""};
        const canvas = {clearRect(){}, beginPath(){}, arc(){}, stroke(){}};
        const fields = {
          '#radius': {value:inputA, addEventListener(){}},
          '#launches': {value:inputA, addEventListener(){}},
          '#size': {value:inputB, addEventListener(){}},
          'canvas': {getContext(){return canvas}}, 'output':outputField
        };
        const document = {querySelector:id => fields[id]};
        """
        guard let result = context.evaluateScript(adapter + "\n" + source + "\noutputField.textContent;"),
              context.exception == nil, result.isString, let text = result.toString() else { exit(65) }
        let data = Data(text.utf8)
        guard Wire.decode(data) != nil else { exit(65) }
        try FileHandle.standardOutput.write(contentsOf: data)
    }
}
