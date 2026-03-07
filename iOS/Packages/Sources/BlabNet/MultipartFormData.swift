import Foundation

public struct MultipartFormData: Sendable {
    private let boundary = UUID().uuidString
    private var parts: [Part] = []

    private enum Part: Sendable {
        case text(name: String, value: String)
        case file(name: String, filename: String, mimeType: String, data: Data)
    }

    public init() {}

    public mutating func append(name: String, value: String) {
        parts.append(.text(name: name, value: value))
    }

    public mutating func append(name: String, filename: String, mimeType: String, data: Data) {
        parts.append(.file(name: name, filename: filename, mimeType: mimeType, data: data))
    }

    public func finalize() -> (data: Data, contentType: String) {
        var body = Data()
        for part in parts {
            body.append("--\(boundary)\r\n")
            switch part {
            case let .text(name, value):
                body.append("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n")
                body.append("\(value)\r\n")
            case let .file(name, filename, mimeType, data):
                body.append("Content-Disposition: form-data; name=\"\(name)\"; filename=\"\(filename)\"\r\n")
                body.append("Content-Type: \(mimeType)\r\n\r\n")
                body.append(data)
                body.append("\r\n")
            }
        }
        body.append("--\(boundary)--\r\n")
        return (data: body, contentType: "multipart/form-data; boundary=\(boundary)")
    }
}

private extension Data {
    mutating func append(_ string: String) {
        if let data = string.data(using: .utf8) {
            append(data)
        }
    }
}
