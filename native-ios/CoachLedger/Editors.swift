import SwiftUI
import CoachLedgerCore

struct StudentEditor: View {
    @Environment(AppStore.self) private var store
    @State private var draft: Student
    @State private var rate: String
    let existing: Student?
    let currency: String

    init(existing: Student?, currency: String) {
        self.existing = existing; self.currency = currency
        _draft = State(initialValue: existing ?? Student(name: ""))
        _rate = State(initialValue: existing.map { Money.input($0.defaultRateMinor, currency: currency) } ?? "")
    }

    var body: some View {
        EditorFrame(title: existing == nil ? "New student" : "Edit student", save: "Save", action: save) {
            Section("Student") {
                TextField("Name", text: $draft.name).textContentType(.name)
                TextField("Phone (optional)", text: $draft.phone).keyboardType(.phonePad).textContentType(.telephoneNumber)
                TextField("Email (optional)", text: $draft.email).keyboardType(.emailAddress).textContentType(.emailAddress).textInputAutocapitalization(.never)
            }
            Section("Lesson rate") {
                TextField("Amount in \(currency)", text: $rate).keyboardType(.decimalPad)
            }
            Section("Private notes") {
                TextField("Notes (optional)", text: $draft.notes, axis: .vertical).lineLimit(3...6)
            }
        }
    }

    private func save() async -> Bool {
        var student = draft
        guard let minor = rate.isEmpty ? 0 : Money.parse(rate, currency: currency) else {
            store.error = "Enter a valid lesson rate, without grouping separators."; return false
        }
        student.defaultRateMinor = minor
        return await store.mutate { try LedgerEngine.saveStudent(student, in: &$0) }
    }
}

struct PackageEditor: View {
    @Environment(AppStore.self) private var store
    let existing: LessonPackage?
    let studentId: String
    let currency: String
    @State private var id: String
    @State private var count: Int
    @State private var price: String
    @State private var purchased: Date

    init(studentId: String, existing: LessonPackage?, currency: String) {
        self.studentId = studentId; self.existing = existing; self.currency = currency
        _id = State(initialValue: existing?.id ?? UUID().uuidString)
        _count = State(initialValue: existing?.lessonCount ?? 10)
        _price = State(initialValue: existing.map { Money.input($0.priceMinor, currency: currency) } ?? "")
        _purchased = State(initialValue: existing.flatMap { LedgerDate.parse($0.purchasedAt) } ?? Date())
    }
    private var locked: Bool {
        guard let existing else { return false }
        return store.ledger.payments.contains { $0.target == PaymentTarget(kind: .package, id: existing.id) } ||
            store.ledger.lessons.contains { $0.packageId == existing.id && $0.status == .completed }
    }

    var body: some View {
        EditorFrame(title: existing == nil ? "New package" : "Package", save: "Save", action: save) {
            if let existing { Section { PackageIndicator(package: existing, stats: LedgerEngine.stats(existing, in: store.ledger)) } }
            Section {
                Stepper("Lessons: \(count)", value: $count, in: 1...500).disabled(locked)
                TextField("Total price in \(currency)", text: $price).keyboardType(.decimalPad).disabled(locked)
                DatePicker("Purchased", selection: $purchased, displayedComponents: .date).disabled(locked)
            } footer: {
                Text(locked ? "Terms are locked because this package has payment or completed lesson history." : "The full package price becomes due. Record payments separately.")
            }
        }
    }
    private func save() async -> Bool {
        if locked { return true }
        guard let amount = Money.parse(price, currency: currency) else { store.error = "Enter a valid package price."; return false }
        let package = LessonPackage(id: id, studentId: studentId, lessonCount: count, priceMinor: amount,
                                    purchasedAt: LedgerDate.string(purchased), createdAt: existing?.createdAt ?? LedgerDate.string())
        return await store.mutate { try LedgerEngine.savePackage(package, in: &$0) }
    }
}

struct LessonEditor: View {
    @Environment(AppStore.self) private var store
    let existing: Lesson?
    @State private var id: String
    @State private var studentId: String?
    @State private var start: Date
    @State private var duration: Int
    @State private var location: String
    @State private var packageId: String?
    @State private var price: String
    @State private var repeats = false
    @State private var occurrences = 4

    init(ledger: Ledger, studentId: String?, date: Date, existing: Lesson?) {
        self.existing = existing
        let selected = existing?.studentId ?? studentId
        let owner = selected.flatMap { LedgerEngine.student($0, in: ledger) }
        var defaultDate = date
        if existing == nil {
            let calendar = Calendar.current
            if calendar.isDateInToday(date) {
                defaultDate = calendar.dateInterval(of: .hour, for: Date())?.end ?? date
            } else { defaultDate = calendar.date(bySettingHour: 9, minute: 0, second: 0, of: date) ?? date }
        }
        _id = State(initialValue: existing?.id ?? UUID().uuidString)
        _studentId = State(initialValue: selected)
        _start = State(initialValue: existing.flatMap { LedgerDate.parse($0.startAt) } ?? defaultDate)
        _duration = State(initialValue: existing?.durationMin ?? 60)
        _location = State(initialValue: existing?.location ?? "")
        _packageId = State(initialValue: existing?.packageId)
        _price = State(initialValue: Money.input(existing?.priceMinor ?? owner?.defaultRateMinor ?? 0, currency: ledger.settings.currency))
    }
    private var choices: [LessonPackage] {
        store.ledger.packages.filter { $0.studentId == studentId && (LedgerEngine.stats($0, in: store.ledger).unbooked > 0 || $0.id == existing?.packageId) }
    }
    private var billingLocked: Bool {
        guard let existing else { return false }
        return store.ledger.payments.contains { $0.target == PaymentTarget(kind: .lesson, id: existing.id) }
    }

    var body: some View {
        EditorFrame(title: existing == nil ? "New lesson" : "Edit lesson", save: "Save", action: save) {
            Section("Student") {
                Picker("Student", selection: $studentId) {
                    Text("Choose student").tag(String?.none)
                    ForEach(store.ledger.students.filter { $0.archivedAt == nil || $0.id == studentId }) { Text($0.name).tag(Optional($0.id)) }
                }.disabled(existing != nil)
                if store.ledger.students.allSatisfy({ $0.archivedAt != nil }) { Text("Add an active student before booking.").font(.footnote).foregroundStyle(.secondary) }
            }
            Section("Schedule") {
                DatePicker("Starts", selection: $start)
                Picker("Duration", selection: $duration) {
                    ForEach(Array(Set([30, 45, 60, 90, 120, duration])).sorted(), id: \.self) { Text("\($0) min").tag($0) }
                }
                TextField("Location (optional)", text: $location)
                let clashes = (0..<(repeats ? occurrences : 1)).flatMap { step -> [Lesson] in
                    guard let date = Calendar.current.date(byAdding: .day, value: step * 7, to: start) else { return [] }
                    return LedgerEngine.overlaps(start: date, minutes: duration, excluding: existing?.id, in: store.ledger)
                }
                if !clashes.isEmpty {
                    Label("Overlaps \(clashes.count) scheduled or completed lesson(s).", systemImage: "exclamationmark.triangle").font(.footnote).foregroundStyle(.orange)
                }
            }
            Section("Billing") {
                Picker("Package", selection: $packageId) {
                    Text("Standalone lesson").tag(String?.none)
                    ForEach(choices) { package in
                        Text("\(package.lessonCount) lessons • \(LedgerEngine.stats(package, in: store.ledger).unbooked) available").tag(Optional(package.id))
                    }
                }.disabled(billingLocked)
                if packageId == nil {
                    TextField("Price in \(store.ledger.settings.currency)", text: $price).keyboardType(.decimalPad).disabled(billingLocked)
                }
            }
            if existing == nil {
                Section("Repeat") {
                    Toggle("Repeat weekly", isOn: $repeats)
                    if repeats { Stepper("Occurrences: \(occurrences)", value: $occurrences, in: 2...52) }
                }
            }
        }
        .onChange(of: studentId) { _, next in
            guard existing == nil else { return }
            packageId = nil
            let rate = next.flatMap { LedgerEngine.student($0, in: store.ledger)?.defaultRateMinor } ?? 0
            price = Money.input(rate, currency: store.ledger.settings.currency)
        }
    }

    private func save() async -> Bool {
        guard let studentId else { store.error = "Choose a student."; return false }
        guard let minor = packageId == nil ? Money.parse(price, currency: store.ledger.settings.currency) : (existing?.priceMinor ?? 0) else {
            store.error = "Enter a valid lesson price."; return false
        }
        let lesson = Lesson(id: id, studentId: studentId, startAt: LedgerDate.string(start), durationMin: duration,
                            location: location, priceMinor: minor, packageId: packageId)
        return await store.mutate {
            if existing != nil { try LedgerEngine.editLesson(lesson, in: &$0) }
            else { try LedgerEngine.book(lesson, occurrences: repeats ? occurrences : 1, in: &$0) }
        }
    }
}

struct PaymentEditor: View {
    @Environment(AppStore.self) private var store
    @State private var id = UUID().uuidString
    @State private var studentId: String?
    @State private var target: PaymentTarget?
    @State private var amount = ""
    @State private var date = Date()
    @State private var note = ""

    init(studentId: String?) { _studentId = State(initialValue: studentId) }

    private var options: [Payable] {
        studentId.map { LedgerEngine.payable(for: $0, in: store.ledger) } ?? []
    }
    var body: some View {
        EditorFrame(title: "Record payment", save: "Record", action: save) {
            Section {
                Picker("Student", selection: $studentId) {
                    Text("Choose student").tag(String?.none)
                    ForEach(store.ledger.students) { Text($0.name).tag(Optional($0.id)) }
                }
                Picker("Payment for", selection: $target) {
                    Text("Choose record").tag(PaymentTarget?.none)
                    ForEach(options) { item in Text(item.title).tag(Optional(item.target)) }
                }
                if studentId != nil && options.isEmpty { Text("Nothing is currently payable.").foregroundStyle(.secondary) }
            }
            if let item = options.first(where: { $0.target == target }) {
                Section {
                    LabeledContent("Due", value: Money.format(item.due, currency: store.ledger.settings.currency))
                    TextField("Amount received", text: $amount).keyboardType(.decimalPad)
                    Button("Pay remaining amount") { amount = Money.input(item.due, currency: store.ledger.settings.currency) }
                    DatePicker("Received on", selection: $date, displayedComponents: .date)
                    TextField("Note (optional)", text: $note)
                }
            }
        }
        .onChange(of: studentId) { _, _ in target = nil; amount = ""; selectOnlyOption() }
        .onChange(of: target) { _, next in
            if let item = options.first(where: { $0.target == next }) { amount = Money.input(item.due, currency: store.ledger.settings.currency) }
        }
        .onAppear { selectOnlyOption() }
    }
    private func selectOnlyOption() {
        if options.count == 1, let option = options.first {
            target = option.target; amount = Money.input(option.due, currency: store.ledger.settings.currency)
        }
    }
    private func save() async -> Bool {
        guard let studentId, let target, let minor = Money.parse(amount, currency: store.ledger.settings.currency) else {
            store.error = "Choose what was paid and enter a valid amount."; return false
        }
        let payment = Payment(id: id, studentId: studentId, target: target, amountMinor: minor, paidAt: LedgerDate.string(date), note: note)
        return await store.mutate { try LedgerEngine.recordPayment(payment, in: &$0) }
    }
}

struct RefundEditor: View {
    @Environment(AppStore.self) private var store
    let payment: Payment
    let currency: String
    let balance: Minor
    @State private var id = UUID().uuidString
    @State private var amount: String
    @State private var date = Date()
    @State private var note = ""

    init(payment: Payment, currency: String, balance: Minor) {
        self.payment = payment; self.currency = currency; self.balance = balance
        _amount = State(initialValue: Money.input(balance, currency: currency))
    }

    var body: some View {
        EditorFrame(title: "Record refund", save: "Record", action: save) {
            Section {
                LabeledContent("Refundable", value: Money.format(balance, currency: currency))
                TextField("Refund amount", text: $amount).keyboardType(.decimalPad)
                DatePicker("Refunded on", selection: $date, displayedComponents: .date)
                TextField("Reason (optional)", text: $note)
            } footer: { Text("Records money already returned. The original payment remains in history.") }
        }
    }

    private func save() async -> Bool {
        guard let amount = Money.parse(amount, currency: currency) else { store.error = "Enter a valid refund amount."; return false }
        let refund = Refund(id: id, paymentId: payment.id, amountMinor: amount, refundedAt: LedgerDate.string(date), note: note)
        return await store.mutate { try LedgerEngine.recordRefund(refund, in: &$0) }
    }
}
