import Foundation

public typealias RecordID = String
public typealias Minor = Int64

public enum LedgerError: LocalizedError, Equatable, Sendable {
    case invalid(String)
    case notReady
    case stale
    case storageReadFailed(String)
    case unsupportedVersion(Int)

    public var errorDescription: String? {
        switch self {
        case .invalid(let message): message
        case .notReady: "Open or recover your saved ledger before making changes."
        case .stale: "The ledger changed. Reload and try again."
        case .storageReadFailed(let message): "The ledger could not be read. Reload or recover it before saving. \(message)"
        case .unsupportedVersion(let version): "Backup version \(version) is not supported."
        }
    }
}

public enum Appearance: String, Codable, CaseIterable, Sendable { case system, light, dark }
public enum LessonStatus: String, Codable, Sendable { case scheduled, completed, cancelled }
public enum TargetKind: String, Codable, Hashable, Sendable { case package, lesson }

public enum LedgerDate {
    public static func string(_ date: Date = Date()) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: date)
    }

    public static func parse(_ value: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: value) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: value)
    }
}

public struct Settings: Codable, Equatable, Sendable {
    public var businessName = ""
    public var currency = "USD"
    public var appearance: Appearance = .system
    public init() {}
}

public struct Student: Codable, Equatable, Identifiable, Sendable {
    public var id: RecordID
    public var name: String
    public var phone: String
    public var email: String
    public var defaultRateMinor: Minor
    public var notes: String
    public var archivedAt: String?
    public var createdAt: String

    public init(id: RecordID = UUID().uuidString, name: String, phone: String = "", email: String = "", defaultRateMinor: Minor = 0, notes: String = "", archivedAt: String? = nil, createdAt: String = LedgerDate.string()) {
        self.id = id; self.name = name; self.phone = phone; self.email = email
        self.defaultRateMinor = defaultRateMinor; self.notes = notes; self.archivedAt = archivedAt; self.createdAt = createdAt
    }
}

public struct LessonPackage: Codable, Equatable, Identifiable, Sendable {
    public var id: RecordID
    public var studentId: RecordID
    public var lessonCount: Int
    public var priceMinor: Minor
    public var purchasedAt: String
    public var createdAt: String

    public init(id: RecordID = UUID().uuidString, studentId: RecordID, lessonCount: Int, priceMinor: Minor, purchasedAt: String = LedgerDate.string(), createdAt: String = LedgerDate.string()) {
        self.id = id; self.studentId = studentId; self.lessonCount = lessonCount
        self.priceMinor = priceMinor; self.purchasedAt = purchasedAt; self.createdAt = createdAt
    }
}

public struct Lesson: Codable, Equatable, Identifiable, Sendable {
    public var id: RecordID
    public var studentId: RecordID
    public var startAt: String
    public var durationMin: Int
    public var location: String
    public var priceMinor: Minor
    public var packageId: RecordID?
    public var status: LessonStatus
    public var completedAt: String?
    public var cancelledAt: String?
    public var seriesId: RecordID?
    public var createdAt: String

    public init(id: RecordID = UUID().uuidString, studentId: RecordID, startAt: String, durationMin: Int = 60, location: String = "", priceMinor: Minor = 0, packageId: RecordID? = nil, status: LessonStatus = .scheduled, completedAt: String? = nil, cancelledAt: String? = nil, seriesId: RecordID? = nil, createdAt: String = LedgerDate.string()) {
        self.id = id; self.studentId = studentId; self.startAt = startAt; self.durationMin = durationMin
        self.location = location; self.priceMinor = priceMinor; self.packageId = packageId; self.status = status
        self.completedAt = completedAt; self.cancelledAt = cancelledAt; self.seriesId = seriesId; self.createdAt = createdAt
    }
}

public struct PaymentTarget: Codable, Equatable, Hashable, Sendable {
    public var kind: TargetKind
    public var id: RecordID
    public init(kind: TargetKind, id: RecordID) { self.kind = kind; self.id = id }
}

public struct Payment: Codable, Equatable, Identifiable, Sendable {
    public var id: RecordID
    public var studentId: RecordID
    public var target: PaymentTarget
    public var amountMinor: Minor
    public var paidAt: String
    public var note: String
    public var createdAt: String

    public init(id: RecordID = UUID().uuidString, studentId: RecordID, target: PaymentTarget, amountMinor: Minor, paidAt: String = LedgerDate.string(), note: String = "", createdAt: String = LedgerDate.string()) {
        self.id = id; self.studentId = studentId; self.target = target; self.amountMinor = amountMinor
        self.paidAt = paidAt; self.note = note; self.createdAt = createdAt
    }
}

public struct Refund: Codable, Equatable, Identifiable, Sendable {
    public var id: RecordID
    public var paymentId: RecordID
    public var amountMinor: Minor
    public var refundedAt: String
    public var note: String

    public init(id: RecordID = UUID().uuidString, paymentId: RecordID, amountMinor: Minor, refundedAt: String = LedgerDate.string(), note: String = "") {
        self.id = id; self.paymentId = paymentId; self.amountMinor = amountMinor; self.refundedAt = refundedAt; self.note = note
    }
}

public struct Ledger: Codable, Equatable, Sendable {
    public static let currentVersion = 2
    public private(set) var version = Ledger.currentVersion
    public var settings = Settings()
    public var students: [Student] = []
    public var packages: [LessonPackage] = []
    public var lessons: [Lesson] = []
    public var payments: [Payment] = []
    public var refunds: [Refund] = []
    public init() {}

    enum CodingKeys: String, CodingKey { case version, settings, students, packages, lessons, payments, refunds }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let source = try container.decode(Int.self, forKey: .version)
        guard source == 1 || source == Self.currentVersion else { throw LedgerError.unsupportedVersion(source) }
        settings = try container.decode(Settings.self, forKey: .settings)
        students = try container.decode([Student].self, forKey: .students)
        packages = try container.decode([LessonPackage].self, forKey: .packages)
        lessons = try container.decode([Lesson].self, forKey: .lessons)
        payments = try container.decode([Payment].self, forKey: .payments)
        if source == 1 {
            // V1 never had refund records. Reject a downgraded snapshot instead of discarding money history.
            let unexpected = try container.decodeIfPresent([Refund].self, forKey: .refunds) ?? []
            guard unexpected.isEmpty else { throw LedgerError.invalid("Version 1 cannot contain refund history.") }
            refunds = []
        } else {
            refunds = try container.decode([Refund].self, forKey: .refunds)
        }
        version = Self.currentVersion
    }
}
