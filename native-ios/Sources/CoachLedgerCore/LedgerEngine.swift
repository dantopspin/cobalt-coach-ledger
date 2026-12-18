import Foundation

public struct PackageStats: Equatable, Sendable {
    public let used: Int
    public let booked: Int
    public let remaining: Int
    public let unbooked: Int
    public let paid: Minor
    public let outstanding: Minor
    public let earned: Minor
}

public struct PeriodSummary: Equatable, Sendable {
    public var received: Minor = 0
    public var refunded: Minor = 0
    public var netReceived: Minor { received - refunded }
    public var earned: Minor = 0
    public var completedLessons = 0
    public var teachingMinutes = 0
}

public struct Payable: Identifiable, Sendable {
    public var id: PaymentTarget { target }
    public let target: PaymentTarget
    public let due: Minor
    public let title: String
}

public enum LedgerEngine {
    private static func require(_ condition: Bool, _ message: String) throws {
        if !condition { throw LedgerError.invalid(message) }
    }

    public static func student(_ id: RecordID, in ledger: Ledger) -> Student? { ledger.students.first { $0.id == id } }
    public static func package(_ id: RecordID, in ledger: Ledger) -> LessonPackage? { ledger.packages.first { $0.id == id } }
    public static func lesson(_ id: RecordID, in ledger: Ledger) -> Lesson? { ledger.lessons.first { $0.id == id } }
    public static func payment(_ id: RecordID, in ledger: Ledger) -> Payment? { ledger.payments.first { $0.id == id } }

    public static func netPayment(_ payment: Payment, in ledger: Ledger) -> Minor {
        payment.amountMinor - ledger.refunds.filter { $0.paymentId == payment.id }.reduce(0) { $0 + $1.amountMinor }
    }

    public static func paid(_ target: PaymentTarget, in ledger: Ledger) -> Minor {
        ledger.payments.filter { $0.target == target }.reduce(0) { $0 + netPayment($1, in: ledger) }
    }

    public static func stats(_ package: LessonPackage, in ledger: Ledger) -> PackageStats {
        let linked = ledger.lessons.filter { $0.packageId == package.id }
        let used = linked.filter { $0.status == .completed }.count
        let booked = linked.filter { $0.status == .scheduled }.count
        let paidAmount = paid(PaymentTarget(kind: .package, id: package.id), in: ledger)
        return PackageStats(used: used, booked: booked, remaining: max(0, package.lessonCount - used),
                            unbooked: max(0, package.lessonCount - used - booked), paid: paidAmount,
                            outstanding: max(0, package.priceMinor - paidAmount),
                            earned: Money.allocation(package.priceMinor, count: package.lessonCount).prefix(used).reduce(0, +))
    }

    public static func outstanding(for studentId: RecordID? = nil, in ledger: Ledger) -> Minor {
        let packages = ledger.packages.filter { studentId == nil || $0.studentId == studentId }
        let lessons = ledger.lessons.filter { (studentId == nil || $0.studentId == studentId) && $0.packageId == nil && $0.status == .completed }
        return packages.reduce(0) { $0 + stats($1, in: ledger).outstanding } +
            lessons.reduce(0) { sum, lesson in
                sum + max(0, lesson.priceMinor - paid(PaymentTarget(kind: .lesson, id: lesson.id), in: ledger))
            }
    }

    public static func refundDue(for studentId: RecordID? = nil, in ledger: Ledger) -> Minor {
        ledger.lessons.filter { (studentId == nil || $0.studentId == studentId) && $0.packageId == nil && $0.status == .cancelled }
            .reduce(0) { $0 + paid(PaymentTarget(kind: .lesson, id: $1.id), in: ledger) }
    }

    public static func orderedLessons(_ lessons: [Lesson]) -> [Lesson] {
        lessons.sorted { a, b in
            let first = LedgerDate.parse(a.startAt) ?? .distantPast
            let second = LedgerDate.parse(b.startAt) ?? .distantPast
            return first == second ? a.id < b.id : first < second
        }
    }

    public static func earnedByLesson(in ledger: Ledger) -> [RecordID: Minor] {
        let complete = ledger.lessons.filter { $0.status == .completed }
        var amounts: [RecordID: Minor] = [:]
        for lesson in complete where lesson.packageId == nil { amounts[lesson.id] = lesson.priceMinor }
        for package in ledger.packages {
            let lessons = orderedLessons(complete.filter { $0.packageId == package.id })
            for (lesson, amount) in zip(lessons, Money.allocation(package.priceMinor, count: package.lessonCount)) {
                amounts[lesson.id] = amount
            }
        }
        return amounts
    }

    public static func summary(from: Date, to: Date, in ledger: Ledger) -> PeriodSummary {
        func includes(_ value: String) -> Bool {
            guard let date = LedgerDate.parse(value) else { return false }
            return date >= from && date < to
        }
        var result = PeriodSummary()
        result.received = ledger.payments.filter { includes($0.paidAt) }.reduce(0) { $0 + $1.amountMinor }
        result.refunded = ledger.refunds.filter { includes($0.refundedAt) }.reduce(0) { $0 + $1.amountMinor }
        let earned = earnedByLesson(in: ledger)
        for lesson in ledger.lessons where lesson.status == .completed && includes(lesson.startAt) {
            result.earned += earned[lesson.id, default: 0]
            result.completedLessons += 1
            result.teachingMinutes += lesson.durationMin
        }
        return result
    }

    public static func payable(for studentId: RecordID, in ledger: Ledger) -> [Payable] {
        let packages = ledger.packages.filter { $0.studentId == studentId }.compactMap { package -> Payable? in
            let due = stats(package, in: ledger).outstanding
            return due > 0 ? Payable(target: PaymentTarget(kind: .package, id: package.id), due: due, title: "\(package.lessonCount)-lesson package") : nil
        }
        let lessons = orderedLessons(ledger.lessons.filter { $0.studentId == studentId && $0.packageId == nil && $0.status != .cancelled }).compactMap { lesson -> Payable? in
            let target = PaymentTarget(kind: .lesson, id: lesson.id)
            let due = lesson.priceMinor - paid(target, in: ledger)
            let date = LedgerDate.parse(lesson.startAt)?.formatted(date: .abbreviated, time: .shortened) ?? lesson.startAt
            return due > 0 ? Payable(target: target, due: due, title: "Lesson • \(date)") : nil
        }
        return packages + lessons
    }

    public static func overlaps(start: Date, minutes: Int, excluding id: RecordID? = nil, in ledger: Ledger) -> [Lesson] {
        let end = start.addingTimeInterval(TimeInterval(minutes * 60))
        return ledger.lessons.filter {
            guard $0.id != id, $0.status != .cancelled, let other = LedgerDate.parse($0.startAt) else { return false }
            return other < end && other.addingTimeInterval(TimeInterval($0.durationMin * 60)) > start
        }
    }

    public static func saveStudent(_ value: Student, in ledger: inout Ledger) throws {
        var student = value
        student.name = student.name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        try require(!student.name.isEmpty && student.name.count <= 80, "Enter a student name up to 80 characters.")
        try require(Money.valid(student.defaultRateMinor), "Enter a valid lesson rate.")
        if let index = ledger.students.firstIndex(where: { $0.id == student.id }) {
            student.createdAt = ledger.students[index].createdAt
            ledger.students[index] = student
        } else { ledger.students.append(student) }
    }

    public static func archiveStudent(_ id: RecordID, archived: Bool, in ledger: inout Ledger) throws {
        guard let index = ledger.students.firstIndex(where: { $0.id == id }) else { throw LedgerError.invalid("Student not found.") }
        ledger.students[index].archivedAt = archived ? LedgerDate.string() : nil
    }

    public static func savePackage(_ value: LessonPackage, in ledger: inout Ledger) throws {
        try require(student(value.studentId, in: ledger) != nil, "Student not found.")
        try require((1...500).contains(value.lessonCount) && Money.valid(value.priceMinor), "Enter a valid package count and price.")
        if let index = ledger.packages.firstIndex(where: { $0.id == value.id }) {
            let old = ledger.packages[index]
            try require(old.studentId == value.studentId, "A package cannot move to another student.")
            let usedOrPaid = ledger.lessons.contains { $0.packageId == old.id && $0.status == .completed } ||
                ledger.payments.contains { $0.target == PaymentTarget(kind: .package, id: old.id) }
            if usedOrPaid {
                try require(old.priceMinor == value.priceMinor && old.lessonCount == value.lessonCount && old.purchasedAt == value.purchasedAt,
                            "Terms are locked after a lesson is taught or a payment is recorded. Create a new package instead.")
            }
            try require(value.lessonCount >= stats(old, in: ledger).used + stats(old, in: ledger).booked, "Lessons already use or reserve these sessions.")
            var edited = value; edited.createdAt = old.createdAt
            ledger.packages[index] = edited
        } else { ledger.packages.append(value) }
    }

    public static func deletePackage(_ id: RecordID, in ledger: inout Ledger) throws {
        try require(!ledger.lessons.contains { $0.packageId == id } && !ledger.payments.contains { $0.target == PaymentTarget(kind: .package, id: id) }, "This package has linked history.")
        ledger.packages.removeAll { $0.id == id }
    }

    public static func book(_ lesson: Lesson, occurrences: Int = 1, calendar: Calendar = .current, in ledger: inout Ledger) throws {
        guard let owner = student(lesson.studentId, in: ledger), owner.archivedAt == nil else { throw LedgerError.invalid("Choose an active student.") }
        try require(lesson.status == .scheduled && Money.valid(lesson.priceMinor) && (5...720).contains(lesson.durationMin), "Enter valid lesson details.")
        try require((1...52).contains(occurrences), "Choose between 1 and 52 lessons.")
        guard let date = LedgerDate.parse(lesson.startAt) else { throw LedgerError.invalid("Invalid lesson date.") }
        if let existing = ledger.lessons.first(where: { $0.id == lesson.id }) {
            // Replaying a submission is idempotent; a changed record must use editLesson explicitly.
            try require(existing.studentId == lesson.studentId && existing.startAt == lesson.startAt && existing.packageId == lesson.packageId && existing.durationMin == lesson.durationMin && existing.priceMinor == lesson.priceMinor && existing.location == lesson.location, "This lesson ID is already in use.")
            return
        }
        if let packageId = lesson.packageId {
            guard let package = package(packageId, in: ledger), package.studentId == owner.id else { throw LedgerError.invalid("Invalid package.") }
            try require(stats(package, in: ledger).unbooked >= occurrences, "Not enough unbooked package sessions.")
        }
        var new: [Lesson] = []
        for step in 0..<occurrences {
            guard let start = calendar.date(byAdding: .day, value: step * 7, to: date) else { throw LedgerError.invalid("Invalid recurrence.") }
            var record = lesson
            record.id = step == 0 ? lesson.id : "\(lesson.id)-\(step)"
            record.startAt = LedgerDate.string(start)
            record.seriesId = occurrences > 1 ? "\(lesson.id)-series" : nil
            try require(!ledger.lessons.contains { $0.id == record.id }, "A repeated lesson ID already exists.")
            new.append(record)
        }
        ledger.lessons.append(contentsOf: new)
    }

    public static func editLesson(_ value: Lesson, in ledger: inout Ledger) throws {
        guard let index = ledger.lessons.firstIndex(where: { $0.id == value.id }) else { throw LedgerError.invalid("Lesson not found.") }
        let old = ledger.lessons[index]
        try require(old.status == .scheduled && old.studentId == value.studentId, "Only scheduled lessons can be edited. Undo completion first.")
        try require(Money.valid(value.priceMinor) && (5...720).contains(value.durationMin) && LedgerDate.parse(value.startAt) != nil, "Invalid lesson details.")
        if ledger.payments.contains(where: { $0.target == PaymentTarget(kind: .lesson, id: old.id) }) {
            try require(old.priceMinor == value.priceMinor && old.packageId == value.packageId, "Price and billing are locked after payment.")
        }
        if let packageId = value.packageId, packageId != old.packageId {
            guard let package = package(packageId, in: ledger), package.studentId == old.studentId else { throw LedgerError.invalid("Invalid package.") }
            try require(stats(package, in: ledger).unbooked > 0, "No sessions left to book.")
        }
        var edited = old
        edited.startAt = value.startAt; edited.durationMin = value.durationMin; edited.location = value.location
        edited.priceMinor = value.priceMinor; edited.packageId = value.packageId
        ledger.lessons[index] = edited
    }

    public static func complete(_ id: RecordID, at date: Date = Date(), in ledger: inout Ledger) throws {
        guard let index = ledger.lessons.firstIndex(where: { $0.id == id }) else { throw LedgerError.invalid("Lesson not found.") }
        if ledger.lessons[index].status == .completed { return }
        try require(ledger.lessons[index].status == .scheduled, "Restore the cancelled lesson first.")
        if let packageId = ledger.lessons[index].packageId {
            guard let package = package(packageId, in: ledger) else { throw LedgerError.invalid("Package not found.") }
            try require(stats(package, in: ledger).remaining > 0, "No package sessions remain.")
        }
        ledger.lessons[index].status = .completed
        ledger.lessons[index].completedAt = LedgerDate.string(date)
    }

    public static func undoCompletion(_ id: RecordID, in ledger: inout Ledger) throws {
        guard let index = ledger.lessons.firstIndex(where: { $0.id == id }) else { throw LedgerError.invalid("Lesson not found.") }
        if ledger.lessons[index].status != .completed { return }
        ledger.lessons[index].status = .scheduled; ledger.lessons[index].completedAt = nil
    }

    public static func cancel(_ id: RecordID, in ledger: inout Ledger) throws {
        guard let index = ledger.lessons.firstIndex(where: { $0.id == id }) else { throw LedgerError.invalid("Lesson not found.") }
        if ledger.lessons[index].status == .cancelled { return }
        try require(ledger.lessons[index].status == .scheduled, "Undo completion before cancelling.")
        ledger.lessons[index].status = .cancelled; ledger.lessons[index].cancelledAt = LedgerDate.string()
    }

    public static func restore(_ id: RecordID, in ledger: inout Ledger) throws {
        guard let index = ledger.lessons.firstIndex(where: { $0.id == id }) else { throw LedgerError.invalid("Lesson not found.") }
        if ledger.lessons[index].status != .cancelled { return }
        if let packageId = ledger.lessons[index].packageId {
            guard let package = package(packageId, in: ledger), stats(package, in: ledger).unbooked > 0 else { throw LedgerError.invalid("No package sessions remain.") }
        }
        ledger.lessons[index].status = .scheduled; ledger.lessons[index].cancelledAt = nil
    }

    public static func recordPayment(_ value: Payment, in ledger: inout Ledger) throws {
        if let old = payment(value.id, in: ledger) {
            try require(old == value, "Payment ID already exists.")
            return
        }
        try require(Money.valid(value.amountMinor) && value.amountMinor > 0 && LedgerDate.parse(value.paidAt) != nil, "Enter a valid positive payment.")
        guard let item = payable(for: value.studentId, in: ledger).first(where: { $0.target == value.target }) else { throw LedgerError.invalid("Nothing is payable on this record.") }
        try require(value.amountMinor <= item.due, "Payment exceeds the remaining amount.")
        ledger.payments.append(value)
    }

    public static func recordRefund(_ refund: Refund, in ledger: inout Ledger) throws {
        if let old = ledger.refunds.first(where: { $0.id == refund.id }) {
            try require(old == refund, "Refund ID already exists.")
            return
        }
        guard let payment = payment(refund.paymentId, in: ledger),
              let date = LedgerDate.parse(refund.refundedAt), let paidDate = LedgerDate.parse(payment.paidAt) else { throw LedgerError.invalid("Payment or refund date not found.") }
        try require(Money.valid(refund.amountMinor) && refund.amountMinor > 0 && refund.amountMinor <= netPayment(payment, in: ledger) && date >= paidDate, "Invalid refund amount or date.")
        ledger.refunds.append(refund)
    }

    public static func changeCurrency(_ code: String, in ledger: inout Ledger) throws {
        try require(Money.currencies.contains(code), "Unsupported currency.")
        if ledger.settings.currency == code { return }
        let hasMoney = !ledger.payments.isEmpty || !ledger.packages.isEmpty || !ledger.lessons.isEmpty || ledger.students.contains { $0.defaultRateMinor > 0 }
        try require(!hasMoney, "Currency is locked once money records exist. Existing amounts will never be relabelled.")
        ledger.settings.currency = code
    }
}
