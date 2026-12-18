import Foundation
import Testing
@testable import CoachLedgerCore

private let timestamp = "2026-12-01T12:00:00.000Z"
private let us = Locale(identifier: "en_US")
private func base() throws -> Ledger {
    var ledger = Ledger()
    try LedgerEngine.saveStudent(Student(id: "s", name: "Maya", defaultRateMinor: 8000, createdAt: timestamp), in: &ledger)
    return ledger
}
private func withPackage() throws -> Ledger {
    var ledger = try base()
    try LedgerEngine.savePackage(LessonPackage(id: "p", studentId: "s", lessonCount: 10, priceMinor: 80000, purchasedAt: timestamp, createdAt: timestamp), in: &ledger)
    try LedgerEngine.recordPayment(Payment(id: "pay", studentId: "s", target: PaymentTarget(kind: .package, id: "p"), amountMinor: 30000, paidAt: timestamp, createdAt: timestamp), in: &ledger)
    return ledger
}
private func lesson(_ id: String, package: String? = nil, price: Minor = 8000) -> Lesson {
    Lesson(id: id, studentId: "s", startAt: timestamp, priceMinor: price, packageId: package, createdAt: timestamp)
}
private func expectFailure(_ action: () throws -> Void) {
    do { try action(); Issue.record("Expected operation to reject invalid input") }
    catch {}
}

@Test func packageScenarioAndUndo() throws {
    var ledger = try withPackage()
    for id in ["l1", "l2", "l3"] {
        try LedgerEngine.book(lesson(id, package: "p"), in: &ledger)
        try LedgerEngine.complete(id, in: &ledger)
    }
    let stats = LedgerEngine.stats(ledger.packages[0], in: ledger)
    #expect(stats.used == 3)
    #expect(stats.remaining == 7)
    #expect(stats.paid == 30000)
    #expect(stats.outstanding == 50000)
    #expect(stats.earned == 24000)
    try LedgerEngine.complete("l1", in: &ledger)
    #expect(LedgerEngine.stats(ledger.packages[0], in: ledger).remaining == 7)
    try LedgerEngine.undoCompletion("l1", in: &ledger)
    #expect(LedgerEngine.stats(ledger.packages[0], in: ledger).remaining == 8)
    #expect(LedgerEngine.stats(ledger.packages[0], in: ledger).earned == 16000)
    #expect(ledger.payments.count == 1)
    try LedgerValidator.validate(ledger)
}

@Test func strictMoney() {
    #expect(Money.parse("800", currency: "USD", locale: us) == 80000)
    #expect(Money.parse("800.05", currency: "USD", locale: us) == 80005)
    #expect(Money.parse("40,5", currency: "EUR", locale: Locale(identifier: "de_DE")) == 4050)
    #expect(Money.parse("0.123", currency: "USD", locale: us) == nil)
    #expect(Money.parse("12abc34", currency: "USD", locale: us) == nil)
    #expect(Money.parse("12,34.56", currency: "USD", locale: us) == nil)
    #expect(Money.parse("1e3", currency: "USD", locale: us) == nil)
    #expect(Money.parse("10.5", currency: "JPY", locale: us) == nil)
    #expect(Money.parse("-10", currency: "USD", locale: us) == nil)
    #expect(Money.allocation(10000, count: 3) == [3334, 3333, 3333])
}

@Test func duplicatePaymentAndOvershoot() throws {
    var ledger = try withPackage()
    let payment = Payment(id: "pay2", studentId: "s", target: PaymentTarget(kind: .package, id: "p"), amountMinor: 10000)
    try LedgerEngine.recordPayment(payment, in: &ledger)
    try LedgerEngine.recordPayment(payment, in: &ledger)
    #expect(ledger.payments.count == 2)
    let excessive = Payment(studentId: "s", target: PaymentTarget(kind: .package, id: "p"), amountMinor: 40001)
    expectFailure { try LedgerEngine.recordPayment(excessive, in: &ledger) }
}

@Test func capacityAndCancellation() throws {
    var ledger = try base()
    try LedgerEngine.savePackage(LessonPackage(id: "p", studentId: "s", lessonCount: 1, priceMinor: 5000), in: &ledger)
    try LedgerEngine.book(lesson("a", package: "p"), in: &ledger)
    expectFailure { try LedgerEngine.book(lesson("b", package: "p"), in: &ledger) }
    try LedgerEngine.cancel("a", in: &ledger)
    try LedgerEngine.book(lesson("b", package: "p"), in: &ledger)
    expectFailure { try LedgerEngine.restore("a", in: &ledger) }
    try LedgerEngine.complete("b", in: &ledger)
    #expect(LedgerEngine.stats(ledger.packages[0], in: ledger).remaining == 0)
}

@Test func historicalTermsAreLocked() throws {
    var ledger = try withPackage()
    try LedgerEngine.book(lesson("l", package: "p"), in: &ledger)
    try LedgerEngine.complete("l", in: &ledger)
    var changed = ledger.packages[0]
    changed.priceMinor = 160000
    expectFailure { try LedgerEngine.savePackage(changed, in: &ledger) }
    #expect(LedgerEngine.stats(ledger.packages[0], in: ledger).earned == 8000)
    expectFailure { try LedgerEngine.changeCurrency("EUR", in: &ledger) }
}

@Test func standaloneRevenueAndRefundAccounting() throws {
    var ledger = try base()
    try LedgerEngine.book(lesson("standalone"), in: &ledger)
    #expect(LedgerEngine.outstanding(in: ledger) == 0)
    try LedgerEngine.complete("standalone", in: &ledger)
    #expect(LedgerEngine.outstanding(in: ledger) == 8000)
    let payment = Payment(id: "cash", studentId: "s", target: PaymentTarget(kind: .lesson, id: "standalone"), amountMinor: 8000, paidAt: timestamp)
    try LedgerEngine.recordPayment(payment, in: &ledger)
    try LedgerEngine.recordRefund(Refund(id: "refund", paymentId: "cash", amountMinor: 2000, refundedAt: "2027-01-01T12:00:00.000Z"), in: &ledger)
    #expect(LedgerEngine.outstanding(in: ledger) == 2000)
    let december = try #require(LedgerDate.parse("2026-12-01T00:00:00Z"))
    let january = try #require(LedgerDate.parse("2027-01-01T00:00:00Z"))
    let february = try #require(LedgerDate.parse("2027-02-01T00:00:00Z"))
    #expect(LedgerEngine.summary(from: december, to: january, in: ledger).received == 8000)
    #expect(LedgerEngine.summary(from: january, to: february, in: ledger).netReceived == -2000)
    #expect(ledger.payments.count == 1)
    expectFailure { try LedgerEngine.recordRefund(Refund(paymentId: "cash", amountMinor: 6001), in: &ledger) }
}

@Test func cancelledPrepaymentNeedsRefund() throws {
    var ledger = try base()
    try LedgerEngine.book(lesson("l"), in: &ledger)
    try LedgerEngine.recordPayment(Payment(id: "p", studentId: "s", target: PaymentTarget(kind: .lesson, id: "l"), amountMinor: 8000, paidAt: timestamp), in: &ledger)
    try LedgerEngine.cancel("l", in: &ledger)
    #expect(LedgerEngine.outstanding(in: ledger) == 0)
    #expect(LedgerEngine.refundDue(in: ledger) == 8000)
    try LedgerEngine.recordRefund(Refund(paymentId: "p", amountMinor: 8000, refundedAt: "2026-12-02T12:00:00Z"), in: &ledger)
    #expect(LedgerEngine.refundDue(in: ledger) == 0)
}

@Test func recurrenceAndOverlap() throws {
    var ledger = try base()
    let value = lesson("series")
    try LedgerEngine.book(value, occurrences: 4, in: &ledger)
    try LedgerEngine.book(value, occurrences: 4, in: &ledger)
    #expect(ledger.lessons.count == 4)
    let start = try #require(LedgerDate.parse(timestamp))
    #expect(LedgerEngine.overlaps(start: start, minutes: 60, in: ledger).count == 1)
}

@Test func rejectBrokenLedgerAndUnsupportedVersions() throws {
    var ledger = try withPackage()
    ledger.payments.append(ledger.payments[0])
    expectFailure { try LedgerValidator.validate(ledger) }
    ledger.payments.removeLast()
    ledger.payments[0].target.id = "nonexistent"
    expectFailure { try LedgerValidator.validate(ledger) }
    let unknown = Data(#"{"version":99}"#.utf8)
    expectFailure { _ = try LedgerValidator.decode(unknown) }
}

@Test func legacyVersionMigratesExactly() throws {
    let ledger = try withPackage()
    let encoded = try LedgerValidator.encode(ledger)
    var dictionary = try #require(JSONSerialization.jsonObject(with: encoded) as? [String: Any])
    dictionary["version"] = 1
    dictionary.removeValue(forKey: "refunds")
    let imported = try LedgerValidator.decode(JSONSerialization.data(withJSONObject: dictionary))
    #expect(imported == ledger)
}

@Test func persistenceAndReadFailureBlockWrites() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let disk = LedgerDisk(directory: dir)
    let empty = try await disk.open()
    let ledger = try withPackage()
    try await disk.commit(expected: empty, next: ledger)
    let reopened = LedgerDisk(directory: dir)
    let reopenedLedger = try await reopened.open()
    #expect(reopenedLedger == ledger)
    let corrupt = Data("not JSON".utf8)
    try corrupt.write(to: disk.file, options: .atomic)
    do { _ = try await reopened.open(); Issue.record("Corruption accepted") } catch {}
    do { try await reopened.commit(expected: ledger, next: Ledger()); Issue.record("Write after failed read accepted") } catch {}
    let afterFailure = try Data(contentsOf: disk.file)
    #expect(afterFailure == corrupt)
    let recovered = try await reopened.restore(LedgerValidator.encode(ledger))
    #expect(recovered == ledger)
    let finalLedger = try await LedgerDisk(directory: dir).open()
    #expect(finalLedger == ledger)
}

@Test func staleWritesBlocked() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let first = LedgerDisk(directory: dir)
    let second = LedgerDisk(directory: dir)
    let snapshot = try await first.open()
    _ = try await second.open()
    let ledger = try base()
    try await first.commit(expected: snapshot, next: ledger)
    do { try await second.commit(expected: snapshot, next: Ledger()); Issue.record("Stale write accepted") } catch {}
    let finalLedger = try await LedgerDisk(directory: dir).open()
    #expect(finalLedger == ledger)
}

@Test func exportEscapingAndRefunds() throws {
    var ledger = try withPackage()
    var student = ledger.students[0]
    student.name = "  =HYPERLINK(\"test\")"
    student.notes = "PRIVATE STUDENT NOTE"
    try LedgerEngine.saveStudent(student, in: &ledger)
    try LedgerEngine.recordRefund(Refund(id: "refund", paymentId: "pay", amountMinor: 1000, refundedAt: timestamp), in: &ledger)
    let utc = try #require(TimeZone(secondsFromGMT: 0))
    let csv = LedgerExports.paymentsCSV(ledger, timeZone: utc)
    #expect(csv.contains("\"'=HYPERLINK(\"\"test\"\")\""))
    #expect(csv.contains(",Payment,300,,USD,"))
    #expect(csv.contains(",Refund,,10,USD,"))
    #expect(!csv.contains(student.notes))
    #expect(!LedgerExports.studentSummary(student, ledger: ledger).contains(student.notes))
}

@Test func allocationConservesEveryMinorUnit() {
    // Deterministic property coverage, including indivisible totals and record limits.
    let totals: [Minor] = [0, 1, 2, 99, 100, 101, 79999, Money.maximum - 1, Money.maximum]
    for count in [1, 2, 3, 7, 13, 99, 500] {
        for total in totals {
            let parts = Money.allocation(total, count: count)
            #expect(parts.count == count)
            #expect(parts.reduce(0, +) == total)
            #expect(parts.allSatisfy { $0 >= 0 })
            #expect((parts.max() ?? 0) - (parts.min() ?? 0) <= 1)
        }
    }
    #expect(Money.allocation(-1, count: 3).isEmpty)
    #expect(Money.allocation(Money.maximum + 1, count: 3).isEmpty)
    #expect(Money.input(-1, currency: "USD", locale: us) == "-0.01")
    #expect(Money.input(-105, currency: "USD", locale: us) == "-1.05")
    #expect(Money.input(.min, currency: "JPY", locale: us) == "-9223372036854775808")
    #expect(Money.parse(Money.input(Money.maximum, currency: "USD", locale: us), currency: "USD", locale: us) == Money.maximum)
}

@Test func recurrenceRetryCannotChangeSeriesOrPartiallyCommit() throws {
    var ledger = try withPackage()
    var value = lesson("recurrence", package: "p")
    value.startAt = "2026-12-01T12:00:00Z" // Same instant as canonical fractional timestamp.
    try LedgerEngine.book(value, occurrences: 3, in: &ledger)
    let booked = ledger
    try LedgerEngine.book(value, occurrences: 3, in: &ledger)
    #expect(ledger == booked)
    expectFailure { try LedgerEngine.book(value, occurrences: 2, in: &ledger) }
    expectFailure { try LedgerEngine.book(value, occurrences: 4, in: &ledger) }
    #expect(ledger == booked)
    try LedgerEngine.saveStudent(Student(id: "collision-1", name: "Other"), in: &ledger)
    let before = ledger
    expectFailure { try LedgerEngine.book(lesson("collision", package: "p"), occurrences: 3, in: &ledger) }
    #expect(ledger == before)
    var edited = ledger.lessons[1]
    edited.location = "Other court"
    try LedgerEngine.editLesson(edited, in: &ledger)
    let afterEdit = ledger
    expectFailure { try LedgerEngine.book(value, occurrences: 3, in: &ledger) }
    #expect(ledger == afterEdit)
}

@Test func weeklyRecurrencePreservesLocalHourAcrossDST() throws {
    var ledger = try base()
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try #require(TimeZone(identifier: "America/New_York"))
    var value = lesson("dst")
    // 9 am local, before the spring clock change.
    value.startAt = "2026-03-01T14:00:00Z"
    try LedgerEngine.book(value, occurrences: 3, calendar: calendar, in: &ledger)
    let dates = try ledger.lessons.map { try #require(LedgerDate.parse($0.startAt)) }
    #expect(dates.map { calendar.component(.hour, from: $0) } == [9, 9, 9])
    #expect(dates[1].timeIntervalSince(dates[0]) == 167 * 3600)
    #expect(dates[2].timeIntervalSince(dates[1]) == 168 * 3600)
    #expect(LedgerEngine.overlaps(start: dates[0].addingTimeInterval(3600), minutes: 60, in: ledger).isEmpty)
    #expect(LedgerEngine.overlaps(start: dates[0].addingTimeInterval(3599), minutes: 60, in: ledger).count == 1)
}

@Test func rejectsCrossEntityIDsAndInvalidRecordDatesBeforeMutation() throws {
    var ledger = try withPackage()
    let before = ledger
    expectFailure { try LedgerEngine.book(lesson("s"), in: &ledger) }
    expectFailure { try LedgerEngine.savePackage(LessonPackage(id: "s", studentId: "s", lessonCount: 4, priceMinor: 80), in: &ledger) }
    expectFailure { try LedgerEngine.recordPayment(Payment(id: "s", studentId: "s", target: PaymentTarget(kind: .package, id: "p"), amountMinor: 100), in: &ledger) }
    expectFailure { try LedgerEngine.recordRefund(Refund(id: "s", paymentId: "pay", amountMinor: 100), in: &ledger) }
    expectFailure { try LedgerEngine.saveStudent(Student(id: "  ", name: "No ID"), in: &ledger) }
    expectFailure { try LedgerEngine.saveStudent(Student(id: "bad", name: "Bad Date", createdAt: "invalid"), in: &ledger) }
    #expect(ledger == before)
}

@Test func downgradedBackupCannotDiscardRefundHistory() throws {
    var ledger = try withPackage()
    try LedgerEngine.recordRefund(Refund(id: "refund", paymentId: "pay", amountMinor: 100, refundedAt: timestamp), in: &ledger)
    let encoded = try LedgerValidator.encode(ledger)
    var dictionary = try #require(JSONSerialization.jsonObject(with: encoded) as? [String: Any])
    dictionary["version"] = 1
    let disguised = try JSONSerialization.data(withJSONObject: dictionary)
    expectFailure { _ = try LedgerValidator.decode(disguised) }
    #expect(try LedgerValidator.decode(encoded) == ledger)
}

@Test func aggregateBalancesAndPeriodBoundaryReconcile() throws {
    var ledger = try withPackage()
    try LedgerEngine.book(lesson("lesson", package: "p"), in: &ledger)
    try LedgerEngine.complete("lesson", in: &ledger)
    var standalone = lesson("separate")
    standalone.startAt = "2027-01-01T00:00:00Z"
    try LedgerEngine.book(standalone, in: &ledger)
    try LedgerEngine.complete("separate", in: &ledger)
    let target = PaymentTarget(kind: .lesson, id: "separate")
    try LedgerEngine.recordPayment(Payment(id: "paid", studentId: "s", target: target, amountMinor: 8000, paidAt: "2027-01-01T00:00:00Z"), in: &ledger)
    try LedgerEngine.recordRefund(Refund(id: "returned", paymentId: "paid", amountMinor: 100, refundedAt: "2027-01-02T00:00:00Z"), in: &ledger)
    #expect(LedgerEngine.paid(target, in: ledger) == 7900)
    #expect(LedgerEngine.outstanding(in: ledger) == 50100)
    #expect(LedgerEngine.outstanding(for: "s", in: ledger) == 50100)
    #expect(LedgerEngine.payable(for: "s", in: ledger).reduce(0) { $0 + $1.due } == 50100)
    let december = try #require(LedgerDate.parse("2026-12-01T00:00:00Z"))
    let january = try #require(LedgerDate.parse("2027-01-01T00:00:00Z"))
    let february = try #require(LedgerDate.parse("2027-02-01T00:00:00Z"))
    let dec = LedgerEngine.summary(from: december, to: january, in: ledger)
    let jan = LedgerEngine.summary(from: january, to: february, in: ledger)
    #expect(dec.netReceived == 30000)
    #expect(jan.netReceived == 7900)
    #expect(dec.earned == 8000 && jan.earned == 8000)
    let all = LedgerEngine.summary(from: december, to: february, in: ledger)
    #expect(all.netReceived == dec.netReceived + jan.netReceived)
    #expect(all.earned == dec.earned + jan.earned)
}

@Test func recoveryRetainsPreviousValidLedgerAndCorruptBytes() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let disk = LedgerDisk(directory: dir)
    let empty = try await disk.open()
    let first = try base()
    let second = try withPackage()
    try await disk.commit(expected: empty, next: first)
    try await disk.commit(expected: first, next: second)
    let backup = try await disk.previousBackup()
    #expect(try LedgerValidator.decode(backup) == first)
    let restored = try await disk.restore(backup)
    #expect(restored == first)
    let prior = try await disk.previousBackup()
    #expect(try LedgerValidator.decode(prior) == second)
    let corrupt = Data("BROKEN".utf8)
    try corrupt.write(to: disk.file, options: .atomic)
    let restoredAgain = try await disk.restore(prior)
    #expect(restoredAgain == second)
    let retained = try await disk.previousBackup()
    #expect(try LedgerValidator.decode(retained) == second)
    let archived = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
        .filter { $0.lastPathComponent.hasPrefix("recovery-") }
    let archivedBytes = try archived.map { try Data(contentsOf: $0) }
    #expect(archivedBytes.contains(corrupt))
}

@Test func missingPrimaryWithBackupNeverBecomesNewLedger() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let disk = LedgerDisk(directory: dir)
    let empty = try await disk.open()
    let first = try base()
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let data = try LedgerValidator.encode(first)
    try data.write(to: disk.backup)
    do { try await disk.commit(expected: empty, next: first); Issue.record("Backup was ignored") } catch {}
    #expect(!FileManager.default.fileExists(atPath: disk.file.path))
    do { _ = try await disk.open(); Issue.record("Missing primary treated as new ledger") } catch {}
    let previous = try await disk.previousBackup()
    let restored = try await disk.restore(previous)
    #expect(restored == first)
}

@Test func failedBackupWriteDoesNotChangePrimary() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let disk = LedgerDisk(directory: dir)
    let empty = try await disk.open()
    let first = try base()
    let second = try withPackage()
    try await disk.commit(expected: empty, next: first)
    let before = try Data(contentsOf: disk.file)
    // A directory at the backup path causes a write failure without chmod,
    // root privileges or platform-specific fault injection.
    try FileManager.default.createDirectory(at: disk.backup, withIntermediateDirectories: false)
    do { try await disk.commit(expected: first, next: second); Issue.record("Failed backup write was accepted") } catch {}
    let after = try Data(contentsOf: disk.file)
    #expect(after == before)
    try FileManager.default.removeItem(at: disk.backup)
    try await disk.commit(expected: first, next: second)
    let prior = try await disk.previousBackup()
    #expect(try LedgerValidator.decode(prior) == first)
}

@Test func staleReadRequiresReopeningEvenWhenOldBytesReturn() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let disk = LedgerDisk(directory: dir)
    let empty = try await disk.open()
    let first = try base()
    let second = try withPackage()
    try await disk.commit(expected: empty, next: first)
    let original = try Data(contentsOf: disk.file)
    try Data("external corruption".utf8).write(to: disk.file, options: .atomic)
    do { try await disk.commit(expected: first, next: second); Issue.record("Stale mutation accepted") } catch {}
    try original.write(to: disk.file, options: .atomic)
    do { try await disk.commit(expected: first, next: second); Issue.record("Retry was authorized without reopening") } catch {}
    let reopened = try await disk.open()
    #expect(reopened == first)
    try await disk.commit(expected: first, next: second)
    let final = try await disk.open()
    #expect(final == second)
}
