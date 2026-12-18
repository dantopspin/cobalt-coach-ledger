import SwiftUI
import Charts
import CoachLedgerCore

private func dayRange(_ date: Date) -> Range<Date> {
    let calendar = Calendar.current
    let start = calendar.startOfDay(for: date)
    return start..<(calendar.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(86400))
}
private func monthRange(_ date: Date) -> Range<Date> {
    let interval = Calendar.current.dateInterval(of: .month, for: date)
    let start = interval?.start ?? date
    return start..<(interval?.end ?? start.addingTimeInterval(2678400))
}
private func scheduled(_ range: Range<Date>, ledger: Ledger) -> [Lesson] {
    LedgerEngine.orderedLessons(ledger.lessons.filter { LedgerDate.parse($0.startAt).map(range.contains) ?? false })
}

struct MoneyFigure: View {
    let title: String
    let amount: Minor
    let currency: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.subheadline).foregroundStyle(.secondary)
            Text(Money.format(amount, currency: currency))
                .font(.title.bold()).monospacedDigit()
                .contentTransition(.numericText())
                .lineLimit(1).minimumScaleFactor(0.55)
        }.accessibilityElement(children: .combine)
    }
}

struct PackageIndicator: View {
    let package: LessonPackage
    let stats: PackageStats
    var body: some View {
        VStack(alignment: .leading, spacing: Brand.spacing) {
            HStack {
                Text("\(stats.remaining) remaining").font(.headline)
                Spacer()
                Text("\(stats.used) / \(package.lessonCount)").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            if package.lessonCount <= 20 {
                HStack(spacing: 3) {
                    ForEach(0..<package.lessonCount, id: \.self) { index in
                        Capsule()
                            .fill(index < stats.used ? Color.accentColor : Color.secondary.opacity(0.16))
                            .frame(height: 10)
                    }
                }.accessibilityHidden(true)
            } else {
                ProgressView(value: Double(stats.used), total: Double(package.lessonCount))
            }
            Text("\(stats.booked) booked • \(stats.unbooked) available").font(.caption).foregroundStyle(.secondary)
        }.accessibilityElement(children: .combine)
    }
}

struct LessonRow: View {
    @Environment(AppStore.self) private var store
    let lesson: Lesson
    var body: some View {
        NavigationLink {
            LessonDetail(lessonId: lesson.id)
        } label: {
            HStack(alignment: .center, spacing: 12) {
                Text(LedgerDate.parse(lesson.startAt)?.formatted(date: .omitted, time: .shortened) ?? "—")
                    .font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
                RoundedRectangle(cornerRadius: 2).fill(lesson.status == .cancelled ? Color.secondary : Color.accentColor).frame(width: 3, height: 40)
                VStack(alignment: .leading, spacing: 4) {
                    Text(LedgerEngine.student(lesson.studentId, in: store.ledger)?.name ?? "Student").font(.headline)
                    Text("\(lesson.durationMin) min" + (lesson.location.isEmpty ? "" : " • " + lesson.location)).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
                if lesson.status == .completed { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).accessibilityLabel("Completed") }
                else if lesson.status == .cancelled { Image(systemName: "xmark.circle").foregroundStyle(.secondary).accessibilityLabel("Cancelled") }
            }
            .padding(.vertical, 4)
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if lesson.status == .scheduled {
                Button("Complete", systemImage: "checkmark") { Task { await store.mutate { try LedgerEngine.complete(lesson.id, in: &$0) } } }.tint(.green)
            } else if lesson.status == .completed {
                Button("Undo", systemImage: "arrow.uturn.backward") { Task { await store.mutate { try LedgerEngine.undoCompletion(lesson.id, in: &$0) } } }.tint(.orange)
            }
        }
    }
}

struct TodayView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        let ledger = store.ledger
        let now = Date()
        let month = monthRange(now)
        let summary = LedgerEngine.summary(from: month.lowerBound, to: month.upperBound, in: ledger)
        let lessons = scheduled(dayRange(now), ledger: ledger)
        let low = ledger.packages.filter {
            let stats = LedgerEngine.stats($0, in: ledger)
            return stats.remaining > 0 && stats.remaining <= 2 && LedgerEngine.student($0.studentId, in: ledger)?.archivedAt == nil
        }
        List {
            Section {
                MoneyFigure(title: "Received this month (net)", amount: summary.netReceived, currency: ledger.settings.currency)
                LabeledContent("Outstanding", value: Money.format(LedgerEngine.outstanding(in: ledger), currency: ledger.settings.currency))
                LabeledContent("Completed lessons", value: String(summary.completedLessons))
                let refunds = LedgerEngine.refundDue(in: ledger)
                if refunds > 0 { LabeledContent("Refunds due", value: Money.format(refunds, currency: ledger.settings.currency)).foregroundStyle(.orange) }
            }
            Section("Schedule") {
                if lessons.isEmpty {
                    ContentUnavailableView {
                        Label("No lessons today", systemImage: "calendar")
                    } description: {
                        Text(ledger.students.isEmpty ? "Add a student to schedule a lesson." : "Your next lesson starts here.")
                    } actions: {
                        Button(ledger.students.isEmpty ? "Add student" : "Book lesson") {
                            store.sheet = ledger.students.isEmpty ? .student(nil) : .lesson(student: nil, date: now, existing: nil)
                        }.buttonStyle(.bordered)
                    }
                }
                ForEach(lessons) { LessonRow(lesson: $0) }
            }
            if !low.isEmpty {
                Section("Packages running low") {
                    ForEach(low) { package in
                        NavigationLink { StudentDetail(studentId: package.studentId) } label: {
                            VStack(alignment: .leading, spacing: Brand.spacing) {
                                Text(LedgerEngine.student(package.studentId, in: ledger)?.name ?? "Student").font(.headline)
                                PackageIndicator(package: package, stats: LedgerEngine.stats(package, in: ledger))
                            }
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .navigationTitle("Today")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Settings", systemImage: "gearshape") { store.sheet = .settings } }
            ToolbarItem(placement: .topBarTrailing) { Button("New lesson", systemImage: "plus") { store.sheet = .lesson(student: nil, date: now, existing: nil) } }
        }
    }
}

struct ScheduleView: View {
    @Environment(AppStore.self) private var store
    @State private var selected = Date()
    @State private var week = false
    var body: some View {
        let calendar = Calendar.current
        let weekStart = calendar.dateInterval(of: .weekOfYear, for: selected)?.start ?? selected
        let dates = week ? (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: weekStart) } : [selected]
        List {
            Section {
                Picker("Schedule view", selection: $week) {
                    Text("Day").tag(false)
                    Text("Week").tag(true)
                }.pickerStyle(.segmented)
                DatePicker("Date", selection: $selected, displayedComponents: .date)
                HStack {
                    Button("Previous", systemImage: "chevron.left") { move(-1) }.labelStyle(.iconOnly).buttonStyle(.plain)
                    Spacer()
                    Button("Today") { selected = Date() }.buttonStyle(.borderless)
                    Spacer()
                    Button("Next", systemImage: "chevron.right") { move(1) }.labelStyle(.iconOnly).buttonStyle(.plain)
                }
            }
            ForEach(dates, id: \.self) { date in
                Section {
                    let lessons = scheduled(dayRange(date), ledger: store.ledger)
                    if lessons.isEmpty {
                        Button("Book lesson", systemImage: "plus") { store.sheet = .lesson(student: nil, date: date, existing: nil) }
                    } else {
                        ForEach(lessons) { LessonRow(lesson: $0) }
                    }
                } header: { Text(date.formatted(.dateTime.weekday(.wide).month().day())) }
            }
        }
        .listStyle(.plain)
        .navigationTitle("Schedule")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { Button("New lesson", systemImage: "plus") { store.sheet = .lesson(student: nil, date: selected, existing: nil) } }
        }
    }
    private func move(_ direction: Int) {
        selected = Calendar.current.date(byAdding: .day, value: direction * (week ? 7 : 1), to: selected) ?? selected
    }
}

struct StudentsView: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""
    @State private var archived = false

    var body: some View {
        let students = store.ledger.students.filter {
            ($0.archivedAt != nil) == archived && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query))
        }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        List {
            Picker("Students", selection: $archived) {
                Text("Active").tag(false)
                Text("Archived").tag(true)
            }.pickerStyle(.segmented)
            if students.isEmpty {
                if !query.isEmpty { ContentUnavailableView.search(text: query) }
                else {
                    ContentUnavailableView {
                        Label(archived ? "No archived students" : "No students", systemImage: "person.2")
                    } description: {
                        Text(archived ? "Archived records remain available here." : "Add your first student to start tracking lessons.")
                    } actions: {
                        if !archived { Button("Add student") { store.sheet = .student(nil) }.buttonStyle(.bordered) }
                    }
                }
            }
            ForEach(students) { student in
                NavigationLink { StudentDetail(studentId: student.id) } label: {
                    HStack(spacing: 12) {
                        Text(student.name.prefix(1).uppercased()).font(.headline)
                            .foregroundStyle(Color.accentColor).frame(width: 44, height: 44)
                            .background(Color.accentColor.opacity(0.1), in: Circle()).accessibilityHidden(true)
                        VStack(alignment: .leading) {
                            Text(student.name).font(.headline)
                            let remaining = store.ledger.packages.filter { $0.studentId == student.id }.reduce(0) { $0 + LedgerEngine.stats($1, in: store.ledger).remaining }
                            Text(remaining > 0 ? "\(remaining) lessons remaining" : "No active package").font(.subheadline).foregroundStyle(.secondary)
                        }
                        Spacer()
                        let due = LedgerEngine.outstanding(for: student.id, in: store.ledger)
                        if due > 0 { Text(Money.format(due, currency: store.ledger.settings.currency)).font(.subheadline.monospacedDigit()) }
                    }
                }
            }
        }
        .listStyle(.plain)
        .navigationTitle("Students")
        .searchable(text: $query, prompt: "Search students")
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Add student", systemImage: "plus") { store.sheet = .student(nil) } } }
    }
}

struct StudentDetail: View {
    @Environment(AppStore.self) private var store
    let studentId: String
    @State private var confirmArchive = false

    var body: some View {
        if let student = LedgerEngine.student(studentId, in: store.ledger) {
            List {
                Section {
                    MoneyFigure(title: "Outstanding", amount: LedgerEngine.outstanding(for: student.id, in: store.ledger), currency: store.ledger.settings.currency)
                    LabeledContent("Usual rate", value: Money.format(student.defaultRateMinor, currency: store.ledger.settings.currency))
                    if !student.phone.isEmpty { LabeledContent("Phone", value: student.phone) }
                    if !student.email.isEmpty { LabeledContent("Email", value: student.email) }
                }
                Section {
                    if student.archivedAt == nil { Button("Book lesson", systemImage: "calendar.badge.plus") { store.sheet = .lesson(student: student.id, date: Date(), existing: nil) } }
                    Button("Add package", systemImage: "square.stack") { store.sheet = .package(student: student.id, existing: nil) }
                    Button("Record payment", systemImage: "banknote") { store.sheet = .payment(student: student.id) }
                }
                Section("Packages") {
                    let packages = store.ledger.packages.filter { $0.studentId == student.id }
                    if packages.isEmpty { Text("No packages").foregroundStyle(.secondary) }
                    ForEach(packages) { package in
                        Button {
                            store.sheet = .package(student: student.id, existing: package)
                        } label: {
                            VStack(alignment: .leading, spacing: Brand.spacing) {
                                PackageIndicator(package: package, stats: LedgerEngine.stats(package, in: store.ledger))
                                Text(Money.format(package.priceMinor, currency: store.ledger.settings.currency)).font(.subheadline)
                            }.foregroundStyle(.primary)
                        }
                    }
                }
                Section("Lessons") {
                    let lessons = LedgerEngine.orderedLessons(store.ledger.lessons.filter { $0.studentId == student.id })
                    if lessons.isEmpty { Text("No lessons").foregroundStyle(.secondary) }
                    ForEach(lessons.reversed()) { LessonRow(lesson: $0) }
                }
                Section("Payments") {
                    let payments = store.ledger.payments.filter { $0.studentId == student.id }
                    if payments.isEmpty { Text("No payments").foregroundStyle(.secondary) }
                    ForEach(payments.reversed()) { PaymentRow(payment: $0) }
                }
                if !student.notes.isEmpty {
                    Section("Private notes") { Text(student.notes) }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle(student.name)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Edit", systemImage: "pencil") { store.sheet = .student(student) }
                        ShareLink(item: summary(student))
                        Button(student.archivedAt == nil ? "Archive" : "Restore", systemImage: "archivebox") { confirmArchive = true }
                    } label: { Label("Student actions", systemImage: "ellipsis.circle") }
                }
            }
            .confirmationDialog(student.archivedAt == nil ? "Archive student?" : "Restore student?", isPresented: $confirmArchive, titleVisibility: .visible) {
                Button(student.archivedAt == nil ? "Archive" : "Restore") {
                    Task { await store.mutate { try LedgerEngine.archiveStudent(student.id, archived: student.archivedAt == nil, in: &$0) } }
                }
                Button("Cancel", role: .cancel) {}
            } message: { Text("Lesson and payment history will be preserved.") }
        } else { ContentUnavailableView("Student not found", systemImage: "person.crop.circle.badge.questionmark") }
    }

    private func summary(_ student: Student) -> String {
        let ledger = store.ledger
        var lines = ["Lesson summary for \(student.name)", "Outstanding: \(Money.format(LedgerEngine.outstanding(for: student.id, in: ledger), currency: ledger.settings.currency))"]
        for package in ledger.packages where package.studentId == student.id {
            let stats = LedgerEngine.stats(package, in: ledger)
            lines.append("\(package.lessonCount) lessons • \(stats.used) completed • \(stats.remaining) remaining")
        }
        return lines.joined(separator: "\n")
    }
}

struct LessonDetail: View {
    @Environment(AppStore.self) private var store
    let lessonId: String
    @State private var confirmCancel = false

    var body: some View {
        if let lesson = LedgerEngine.lesson(lessonId, in: store.ledger) {
            List {
                Section {
                    LabeledContent("Student", value: LedgerEngine.student(lesson.studentId, in: store.ledger)?.name ?? "Student")
                    LabeledContent("Date", value: LedgerDate.parse(lesson.startAt)?.formatted() ?? "—")
                    LabeledContent("Duration", value: "\(lesson.durationMin) min")
                    LabeledContent("Status", value: lesson.status.rawValue.capitalized)
                    if !lesson.location.isEmpty { LabeledContent("Location", value: lesson.location) }
                    if let packageId = lesson.packageId, let package = LedgerEngine.package(packageId, in: store.ledger) {
                        PackageIndicator(package: package, stats: LedgerEngine.stats(package, in: store.ledger))
                    } else {
                        LabeledContent("Price", value: Money.format(lesson.priceMinor, currency: store.ledger.settings.currency))
                        LabeledContent("Paid", value: Money.format(LedgerEngine.paid(PaymentTarget(kind: .lesson, id: lesson.id), in: store.ledger), currency: store.ledger.settings.currency))
                    }
                }
                Section("Actions") {
                    if lesson.status == .scheduled {
                        Button("Mark completed", systemImage: "checkmark.circle") { Task { await store.mutate { try LedgerEngine.complete(lesson.id, in: &$0) } } }
                        Button("Edit or reschedule", systemImage: "pencil") { store.sheet = .lesson(student: lesson.studentId, date: LedgerDate.parse(lesson.startAt) ?? Date(), existing: lesson) }
                        Button("Cancel lesson", role: .destructive) { confirmCancel = true }
                    } else if lesson.status == .completed {
                        Button("Undo completion", systemImage: "arrow.uturn.backward") { Task { await store.mutate { try LedgerEngine.undoCompletion(lesson.id, in: &$0) } } }
                    } else {
                        Button("Restore lesson") { Task { await store.mutate { try LedgerEngine.restore(lesson.id, in: &$0) } } }
                    }
                    if lesson.status != .cancelled && lesson.packageId == nil {
                        Button("Record payment", systemImage: "banknote") { store.sheet = .payment(student: lesson.studentId) }
                    }
                }
                Section("Payments") {
                    let payments = store.ledger.payments.filter { $0.target == PaymentTarget(kind: .lesson, id: lesson.id) }
                    ForEach(payments) { PaymentRow(payment: $0) }
                    if payments.isEmpty { Text("No payments").foregroundStyle(.secondary) }
                }
            }
            .navigationTitle("Lesson")
            .confirmationDialog("Cancel this lesson?", isPresented: $confirmCancel, titleVisibility: .visible) {
                Button("Cancel lesson", role: .destructive) { Task { await store.mutate { try LedgerEngine.cancel(lesson.id, in: &$0) } } }
                Button("Keep lesson", role: .cancel) {}
            } message: { Text("Any payment stays in history. Record a refund separately if money is returned.") }
        } else { ContentUnavailableView("Lesson not found", systemImage: "calendar.badge.exclamationmark") }
    }
}

struct PaymentRow: View {
    @Environment(AppStore.self) private var store
    let payment: Payment
    var body: some View {
        let net = LedgerEngine.netPayment(payment, in: store.ledger)
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                VStack(alignment: .leading) {
                    Text(LedgerEngine.student(payment.studentId, in: store.ledger)?.name ?? "Payment").font(.headline)
                    Text(LedgerDate.parse(payment.paidAt)?.formatted(date: .abbreviated, time: .omitted) ?? "—").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Text(Money.format(payment.amountMinor, currency: store.ledger.settings.currency)).monospacedDigit()
            }
            if net < payment.amountMinor { Text("Refunded " + Money.format(payment.amountMinor - net, currency: store.ledger.settings.currency)).font(.caption).foregroundStyle(.secondary) }
            if net > 0 {
                Button("Record refund") { store.sheet = .refund(payment) }.font(.subheadline).buttonStyle(.borderless)
            }
        }
    }
}

struct IncomeView: View {
    @Environment(AppStore.self) private var store
    @State private var month = Date()
    var body: some View {
        let ledger = store.ledger
        let bounds = monthRange(month)
        let summary = LedgerEngine.summary(from: bounds.lowerBound, to: bounds.upperBound, in: ledger)
        let payments = ledger.payments.filter { LedgerDate.parse($0.paidAt).map(bounds.contains) ?? false }
        let refunds = ledger.refunds.filter { LedgerDate.parse($0.refundedAt).map(bounds.contains) ?? false }
        List {
            Section {
                HStack {
                    Button("Previous month", systemImage: "chevron.left") { move(-1) }.labelStyle(.iconOnly).buttonStyle(.plain)
                    Spacer()
                    Text(month.formatted(.dateTime.month(.wide).year())).font(.headline)
                    Spacer()
                    Button("Next month", systemImage: "chevron.right") { move(1) }.labelStyle(.iconOnly).buttonStyle(.plain)
                }
                MoneyFigure(title: "Net received", amount: summary.netReceived, currency: ledger.settings.currency)
                LabeledContent("Payments received", value: Money.format(summary.received, currency: ledger.settings.currency))
                LabeledContent("Refunds", value: Money.format(summary.refunded, currency: ledger.settings.currency))
                LabeledContent("Earned", value: Money.format(summary.earned, currency: ledger.settings.currency))
                LabeledContent("Outstanding today", value: Money.format(LedgerEngine.outstanding(in: ledger), currency: ledger.settings.currency))
                LabeledContent("Completed lessons", value: String(summary.completedLessons))
                LabeledContent("Teaching hours", value: (Double(summary.teachingMinutes) / 60).formatted(.number.precision(.fractionLength(0...1))))
            }
            if summary.received != 0 || summary.earned != 0 || summary.refunded != 0 {
                Section("This month") {
                    Chart {
                        BarMark(x: .value("Measure", "Received"), y: .value("Minor units", Double(summary.received))).foregroundStyle(Color.accentColor)
                        BarMark(x: .value("Measure", "Earned"), y: .value("Minor units", Double(summary.earned))).foregroundStyle(Color.green)
                        BarMark(x: .value("Measure", "Refunded"), y: .value("Minor units", Double(summary.refunded))).foregroundStyle(Color.orange)
                    }
                    .chartYAxis {
                        AxisMarks { value in
                            AxisGridLine()
                            AxisValueLabel {
                                if let minor = value.as(Double.self), minor.isFinite, abs(minor) < 9_000_000_000_000_000 { Text(Money.format(Int64(minor.rounded()), currency: ledger.settings.currency)).font(.caption2) }
                            }
                        }
                    }
                    .frame(height: 160)
                    .accessibilityLabel("Monthly received, earned and refunded amounts")
                }
            }
            Section("Payments") {
                if payments.isEmpty { ContentUnavailableView("No payments", systemImage: "banknote", description: Text("Recorded payments appear here.")) }
                ForEach(payments.reversed()) { PaymentRow(payment: $0) }
            }
            if !refunds.isEmpty {
                Section("Refunds") {
                    ForEach(refunds.reversed()) { refund in
                        LabeledContent(LedgerDate.parse(refund.refundedAt)?.formatted(date: .abbreviated, time: .omitted) ?? "Refund", value: Money.format(-refund.amountMinor, currency: ledger.settings.currency))
                    }
                }
            }
        }
        .listStyle(.plain)
        .navigationTitle("Income")
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Record payment", systemImage: "plus") { store.sheet = .payment(student: nil) } } }
    }
    private func move(_ value: Int) { month = Calendar.current.date(byAdding: .month, value: value, to: month) ?? month }
}
