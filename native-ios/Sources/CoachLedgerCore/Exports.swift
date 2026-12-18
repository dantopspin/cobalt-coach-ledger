import Foundation

/// Text-only exports; no private student notes, phone numbers or email addresses.
public enum LedgerExports {
    // Protect spreadsheet consumers even when formula markers follow whitespace or control characters.
    private static func cell(_ value: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines.union(.controlCharacters))
        let formula = trimmed.first.map { "=+-@".contains($0) } ?? false
        let safe = formula || value.first == "\t" || value.first == "\r" || value.first == "\n" ? "'" + value : value
        if safe.contains(",") || safe.contains("\"") || safe.contains("\r") || safe.contains("\n") {
            return "\"" + safe.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        return safe
    }

    private static func csv(_ rows: [[String]]) -> String {
        rows.map { $0.map(cell).joined(separator: ",") }.joined(separator: "\r\n") + "\r\n"
    }

    private static func plain(_ amount: Minor, code: String) -> String {
        Money.input(amount, currency: code, locale: Locale(identifier: "en_US_POSIX"))
    }

    private static func date(_ value: String, pattern: String, timeZone: TimeZone) -> String {
        guard let parsed = LedgerDate.parse(value) else { return "" }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = timeZone
        formatter.dateFormat = pattern
        return formatter.string(from: parsed)
    }

    private static func target(_ target: PaymentTarget, ledger: Ledger, timeZone: TimeZone) -> String {
        if target.kind == .package, let package = LedgerEngine.package(target.id, in: ledger) {
            return "\(package.lessonCount)-lesson package"
        }
        if let lesson = LedgerEngine.lesson(target.id, in: ledger) {
            return "Lesson on " + date(lesson.startAt, pattern: "yyyy-MM-dd", timeZone: timeZone)
        }
        return target.kind.rawValue.capitalized
    }

    public static func paymentsCSV(_ ledger: Ledger, timeZone: TimeZone = .current) -> String {
        let code = ledger.settings.currency
        var events: [(stamp: String, id: String, cells: [String])] = []
        for payment in ledger.payments {
            let name = LedgerEngine.student(payment.studentId, in: ledger)?.name ?? "Unknown student"
            events.append((payment.paidAt, payment.id, [
                date(payment.paidAt, pattern: "yyyy-MM-dd", timeZone: timeZone), name,
                target(payment.target, ledger: ledger, timeZone: timeZone), "Payment",
                plain(payment.amountMinor, code: code), "", code, payment.note
            ]))
        }
        for refund in ledger.refunds {
            guard let payment = LedgerEngine.payment(refund.paymentId, in: ledger) else { continue }
            let name = LedgerEngine.student(payment.studentId, in: ledger)?.name ?? "Unknown student"
            events.append((refund.refundedAt, refund.id, [
                date(refund.refundedAt, pattern: "yyyy-MM-dd", timeZone: timeZone), name,
                target(payment.target, ledger: ledger, timeZone: timeZone), "Refund",
                "", plain(refund.amountMinor, code: code), code, refund.note
            ]))
        }
        let ordered = events.sorted {
            let a = LedgerDate.parse($0.stamp) ?? .distantPast
            let b = LedgerDate.parse($1.stamp) ?? .distantPast
            return a == b ? $0.id < $1.id : a < b
        }
        return csv([["Date", "Student", "For", "Type", "Received", "Refunded", "Currency", "Note"]] + ordered.map { $0.cells })
    }

    public static func lessonsCSV(_ ledger: Ledger, timeZone: TimeZone = .current) -> String {
        let code = ledger.settings.currency
        let earned = LedgerEngine.earnedByLesson(in: ledger)
        let rows = LedgerEngine.orderedLessons(ledger.lessons).map { lesson in
            let paid = LedgerEngine.paid(PaymentTarget(kind: .lesson, id: lesson.id), in: ledger)
            return [
                date(lesson.startAt, pattern: "yyyy-MM-dd", timeZone: timeZone),
                date(lesson.startAt, pattern: "HH:mm", timeZone: timeZone),
                LedgerEngine.student(lesson.studentId, in: ledger)?.name ?? "Unknown student",
                String(lesson.durationMin), lesson.location, lesson.status.rawValue,
                lesson.packageId == nil ? "standalone" : "package",
                lesson.packageId == nil ? plain(lesson.priceMinor, code: code) : "",
                plain(earned[lesson.id] ?? 0, code: code),
                lesson.packageId == nil ? plain(paid, code: code) : "", code
            ]
        }
        return csv([["Date", "Time", "Student", "Minutes", "Location", "Status", "Billing", "Price", "Earned", "Paid", "Currency"]] + rows)
    }

    public static func studentSummary(_ student: Student, ledger: Ledger, now: Date = Date()) -> String {
        let code = ledger.settings.currency
        func money(_ amount: Minor) -> String { Money.format(amount, currency: code) }
        var lines = ["Lesson summary for \(student.name)"]
        if !ledger.settings.businessName.isEmpty { lines.append("From \(ledger.settings.businessName)") }
        lines.append(now.formatted(date: .abbreviated, time: .omitted))
        for package in ledger.packages where package.studentId == student.id {
            let stats = LedgerEngine.stats(package, in: ledger)
            lines.append("\(package.lessonCount) lessons, \(money(package.priceMinor)): \(stats.used) completed, \(stats.remaining) remaining. Paid \(money(stats.paid)); due \(money(stats.outstanding)).")
        }
        let lessons = LedgerEngine.orderedLessons(ledger.lessons.filter { $0.studentId == student.id })
        let upcoming = lessons.filter { $0.status == .scheduled && (LedgerDate.parse($0.startAt) ?? .distantPast) >= now }
        if !upcoming.isEmpty {
            lines += ["", "Upcoming lessons"]
            for lesson in upcoming.prefix(5) {
                lines.append("\(LedgerDate.parse(lesson.startAt)?.formatted(date: .abbreviated, time: .shortened) ?? lesson.startAt) • \(lesson.durationMin) min")
            }
        }
        let completed = lessons.filter { $0.status == .completed }
        if !completed.isEmpty {
            lines += ["", "Recent completed lessons (\(completed.count) in total)"]
            for lesson in completed.suffix(5).reversed() {
                lines.append("\(LedgerDate.parse(lesson.startAt)?.formatted(date: .abbreviated, time: .omitted) ?? lesson.startAt) • \(lesson.durationMin) min")
            }
        }
        let payments = ledger.payments.filter { $0.studentId == student.id }
        lines += ["", "Net payments: \(money(payments.reduce(0) { $0 + LedgerEngine.netPayment($1, in: ledger) }))",
                  "Outstanding: \(money(LedgerEngine.outstanding(for: student.id, in: ledger)))"]
        let refundDue = LedgerEngine.refundDue(for: student.id, in: ledger)
        if refundDue > 0 { lines.append("Refund due: \(money(refundDue))") }
        return lines.joined(separator: "\n")
    }
}
