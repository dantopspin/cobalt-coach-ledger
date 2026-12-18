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
