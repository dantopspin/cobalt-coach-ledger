import Foundation

public enum LedgerValidator {
    private static func check(_ condition: Bool, _ message: String) throws {
        if !condition { throw LedgerError.invalid(message) }
    }

    public static func validate(_ ledger: Ledger) throws {
        try check(ledger.version == Ledger.currentVersion, "Unsupported ledger version.")
        try check(Money.currencies.contains(ledger.settings.currency), "Unsupported ledger currency.")
        let ids = ledger.students.map(\.id) + ledger.packages.map(\.id) + ledger.lessons.map(\.id) + ledger.payments.map(\.id) + ledger.refunds.map(\.id)
        try check(ids.count <= 100_000, "Ledger exceeds the supported record count.")
        try check(ids.allSatisfy { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.count <= 200 } && Set(ids).count == ids.count, "Duplicate or invalid record IDs.")
        let students = Dictionary(uniqueKeysWithValues: ledger.students.map { ($0.id, $0) })
        let packages = Dictionary(uniqueKeysWithValues: ledger.packages.map { ($0.id, $0) })
        let lessons = Dictionary(uniqueKeysWithValues: ledger.lessons.map { ($0.id, $0) })
        let payments = Dictionary(uniqueKeysWithValues: ledger.payments.map { ($0.id, $0) })

        func valid(_ value: String?) -> Bool { value.map { LedgerDate.parse($0) != nil } ?? true }
        for student in ledger.students {
            try check(!student.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && student.name.count <= 80 && Money.valid(student.defaultRateMinor) && valid(student.createdAt) && valid(student.archivedAt), "Invalid student record.")
        }
        for package in ledger.packages {
            try check(students[package.studentId] != nil && (1...500).contains(package.lessonCount) && Money.valid(package.priceMinor) && valid(package.purchasedAt) && valid(package.createdAt), "Invalid or orphaned package.")
        }

        var reserved: [RecordID: Int] = [:]
        for lesson in ledger.lessons {
            try check(students[lesson.studentId] != nil && (5...720).contains(lesson.durationMin) && Money.valid(lesson.priceMinor) && valid(lesson.startAt) && valid(lesson.createdAt) && valid(lesson.completedAt) && valid(lesson.cancelledAt), "Invalid or orphaned lesson.")
            try check((lesson.status == .completed) == (lesson.completedAt != nil) && (lesson.status == .cancelled) == (lesson.cancelledAt != nil), "Inconsistent lesson status.")
            if let packageId = lesson.packageId {
                try check(packages[packageId]?.studentId == lesson.studentId, "Lesson references an invalid package.")
                if lesson.status != .cancelled { reserved[packageId, default: 0] += 1 }
            }
        }
        for package in ledger.packages {
            try check(reserved[package.id, default: 0] <= package.lessonCount, "Package is overbooked.")
        }

        var gross: [PaymentTarget: Minor] = [:]
        for payment in ledger.payments {
            try check(students[payment.studentId] != nil && payment.amountMinor > 0 && Money.valid(payment.amountMinor) && valid(payment.paidAt) && valid(payment.createdAt), "Invalid payment.")
            switch payment.target.kind {
            case .package:
                try check(packages[payment.target.id]?.studentId == payment.studentId, "Orphaned or mismatched package payment.")
            case .lesson:
                guard let lesson = lessons[payment.target.id] else { throw LedgerError.invalid("Orphaned lesson payment.") }
                try check(lesson.studentId == payment.studentId && lesson.packageId == nil, "Payment has an invalid lesson target.")
            }
            gross[payment.target, default: 0] += payment.amountMinor
        }

        var refundedByPayment: [RecordID: Minor] = [:]
        for refund in ledger.refunds {
            guard let payment = payments[refund.paymentId], let date = LedgerDate.parse(refund.refundedAt), let paymentDate = LedgerDate.parse(payment.paidAt) else { throw LedgerError.invalid("Orphaned or invalid refund.") }
            try check(refund.amountMinor > 0 && Money.valid(refund.amountMinor) && date >= paymentDate, "Invalid refund.")
            refundedByPayment[payment.id, default: 0] += refund.amountMinor
            try check(refundedByPayment[payment.id, default: 0] <= payment.amountMinor, "Refund exceeds payment.")
            gross[payment.target, default: 0] -= refund.amountMinor
        }
        for (target, net) in gross {
            let price = target.kind == .package ? packages[target.id]?.priceMinor : lessons[target.id]?.priceMinor
            try check(net >= 0 && price.map { net <= $0 } == true, "Payment balance exceeds its target price.")
        }
    }

    public static func decode(_ data: Data) throws -> Ledger {
        let ledger = try JSONDecoder().decode(Ledger.self, from: data)
        try validate(ledger)
        return ledger
    }

    public static func encode(_ ledger: Ledger) throws -> Data {
        try validate(ledger)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(ledger)
    }
}
