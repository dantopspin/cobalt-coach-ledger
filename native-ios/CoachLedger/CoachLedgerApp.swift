import SwiftUI
import Observation
import UniformTypeIdentifiers
import CoachLedgerCore

enum AppRoute: Identifiable {
    case student(Student?)
    case lesson(student: String?, date: Date, existing: Lesson?)
    case package(student: String, existing: LessonPackage?)
    case payment(student: String?, target: PaymentTarget? = nil)
    case refund(Payment)
    case settings

    var id: String {
        switch self {
        case .student(let student): "student-\(student?.id ?? "new")"
        case .lesson(_, _, let lesson): "lesson-\(lesson?.id ?? "new")"
        case .package(let student, let package): "package-\(package?.id ?? student)"
        case .payment(let student, let target): "payment-\(student ?? "new")-\(target?.id ?? "any")"
        case .refund(let payment): "refund-\(payment.id)"
        case .settings: "settings"
        }
    }
}

@MainActor @Observable
final class AppStore {
    private(set) var ledger = Ledger()
    private(set) var ready = false
    private(set) var busy = false
    var startupError: String?
    var error: String?
    var successTick = 0
    var errorTick = 0
    var sheet: AppRoute?
    private let disk: LedgerDisk

    init(directory: URL = URL.applicationSupportDirectory.appendingPathComponent("CoachLedger", isDirectory: true)) {
        disk = LedgerDisk(directory: directory)
    }

    var hasActiveStudents: Bool { ledger.students.contains { $0.archivedAt == nil } }

    func startBooking(student: String? = nil, date: Date = Date()) {
        guard !busy else { return }
        sheet = hasActiveStudents ? .lesson(student: student, date: date, existing: nil) : .student(nil)
    }

    func load() async {
        guard !ready && !busy else { return }
        busy = true; defer { busy = false }
        startupError = nil
        do {
            ledger = try await disk.open()
            ready = true
        } catch { startupError = error.localizedDescription }
    }

    @discardableResult
    func mutate(_ operation: (inout Ledger) throws -> Void) async -> Bool {
        guard ready, !busy else { return false }
        busy = true; defer { busy = false }
        let previous = ledger
        var next = previous
        do {
            try operation(&next)
            if next != previous { try await disk.commit(expected: previous, next: next) }
            ledger = next
            if next != previous { successTick += 1 }
            return true
        } catch {
            // A stale/failed disk read invalidates the in-memory write lease.
            // Move to the existing recovery screen instead of repeatedly attempting saves.
            if let failure = error as? LedgerError {
                switch failure {
                case .stale, .notReady, .storageReadFailed:
                    ready = false
                    sheet = nil
                    startupError = failure.localizedDescription
                    errorTick += 1
                    return false
                default: break
                }
            }
            self.error = error.localizedDescription; errorTick += 1
            return false
        }
    }

    func backupData() throws -> Data { try LedgerValidator.encode(ledger) }

    private func applyRecovery(_ data: Data) async throws {
        ledger = try await disk.restore(data)
        ready = true; startupError = nil; successTick += 1
    }

    func recover(_ data: Data) async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do { try await applyRecovery(data) }
        catch { self.error = error.localizedDescription; errorTick += 1 }
    }

    func recoverPrevious() async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do {
            let previous = try await disk.previousBackup()
            try await applyRecovery(previous)
        } catch { self.error = error.localizedDescription; errorTick += 1 }
    }
}

enum Brand {
    static let cobalt = Color(red: 40/255.0, green: 85/255.0, blue: 232/255.0)
    static let cobaltDark = Color(red: 124/255.0, green: 151/255.0, blue: 1)
    static let spacing: CGFloat = 8
    static let rowSpacing: CGFloat = 12
    static let sectionSpacing: CGFloat = 24
}

struct LedgerBackup: FileDocument {
    static var readableContentTypes: [UTType] { [.json, .commaSeparatedText] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw LedgerError.invalid("Backup file cannot be read.") }
        self.data = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

@main
struct CoachLedgerApp: App {
    @State private var store: AppStore
    private let defaults: UserDefaults

    init() {
        // UI tests exercise real disk persistence in a unique debug-only directory.
        #if DEBUG
        if let raw = ProcessInfo.processInfo.environment["COACH_LEDGER_UI_TEST_ID"],
           let id = UUID(uuidString: raw),
           let isolated = UserDefaults(suiteName: "CoachLedgerUITests.\(id.uuidString)") {
            let directory = URL.applicationSupportDirectory
                .appendingPathComponent("CoachLedgerUITests", isDirectory: true)
                .appendingPathComponent(id.uuidString, isDirectory: true)
            _store = State(initialValue: AppStore(directory: directory))
            defaults = isolated
            return
        }
        #endif
        _store = State(initialValue: AppStore())
        defaults = .standard
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .defaultAppStorage(defaults)
                .preferredColorScheme(store.ledger.settings.appearance == .light ? .light : store.ledger.settings.appearance == .dark ? .dark : nil)
        }
    }
}

struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.colorScheme) private var scheme
    @AppStorage("coachLedger.onboardingCompleted") private var onboardingCompleted = false
    var body: some View {
        @Bindable var store = store
        Group {
            if store.ready && !onboardingCompleted && store.ledger.students.isEmpty {
                OnboardingView { addStudent in
                    onboardingCompleted = true
                    if addStudent { store.sheet = .student(nil) }
                }
            } else if store.ready {
                TabView {
                    Tab("Today", systemImage: "sun.max") { NavigationStack { TodayView() } }
                    Tab("Schedule", systemImage: "calendar") { NavigationStack { ScheduleView() } }
                    Tab("Students", systemImage: "person.2") { NavigationStack { StudentsView() } }
                    Tab("Income", systemImage: "chart.bar") { NavigationStack { IncomeView() } }
                }
            } else if let message = store.startupError {
                NavigationStack {
                    List {
                        ContentUnavailableView("Ledger unavailable", systemImage: "exclamationmark.shield", description: Text(message))
                        Button("Try again") { Task { await store.load() } }
                        RecoveryControls()
                    }.navigationTitle("Recover ledger")
                }
            } else { ProgressView("Opening your ledger…") }
        }
        .task { await store.load() }
        .tint(scheme == .dark ? Brand.cobaltDark : Brand.cobalt)
        .sensoryFeedback(.success, trigger: store.successTick)
        .sensoryFeedback(.error, trigger: store.errorTick)
        .sheet(item: $store.sheet) { route in
            NavigationStack {
                switch route {
                case .student(let student): StudentEditor(existing: student, currency: store.ledger.settings.currency)
                case .lesson(let student, let date, let existing): LessonEditor(ledger: store.ledger, studentId: student, date: date, existing: existing)
                case .package(let student, let existing): PackageEditor(studentId: student, existing: existing, currency: store.ledger.settings.currency)
                case .payment(let student, let target): PaymentEditor(studentId: student, preferredTarget: target)
                case .refund(let payment): RefundEditor(payment: payment, currency: store.ledger.settings.currency, balance: LedgerEngine.netPayment(payment, in: store.ledger))
                case .settings: SettingsView()
                }
            }
            .interactiveDismissDisabled(store.busy)
            .alert("Coach Ledger", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) {
                Button("OK") { store.error = nil }
            } message: { Text(store.error ?? "") }
        }
        .alert("Coach Ledger", isPresented: Binding(get: { store.error != nil && store.sheet == nil }, set: { if !$0 && store.sheet == nil { store.error = nil } })) {
            Button("OK") { store.error = nil }
        } message: { Text(store.error ?? "") }
    }
}


/// A lightweight first-run flow; a restored or already-populated ledger skips setup.
struct OnboardingView: View {
    let finish: (Bool) -> Void
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Brand.sectionSpacing) {
                    VStack(alignment: .leading, spacing: 12) {
                        Image(systemName: "calendar.badge.checkmark")
                            .font(.system(size: 52, weight: .medium))
                            .foregroundStyle(Color.accentColor)
                            .accessibilityHidden(true)
                        Text("Coach Ledger")
                            .font(.largeTitle.bold())
                        Text("Coach more. Keep the books simple.")
                            .font(.title3)
                            .foregroundStyle(.secondary)
                    }
                    VStack(alignment: .leading, spacing: 24) {
                        benefit("Keep every lesson in sight", detail: "Book, complete and reschedule lessons.", symbol: "calendar")
                        benefit("Know what's left", detail: "Track prepaid packages and remaining lessons.", symbol: "person.crop.circle.badge.checkmark")
                        benefit("Know what you're owed", detail: "Separate payments, earned income and outstanding balances.", symbol: "chart.bar")
                    }
                    Text("Your ledger lives on this iPhone. No account required.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: 500, alignment: .leading)
                .padding(24)
                .frame(maxWidth: .infinity, alignment: .center)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                VStack(spacing: 12) {
                    NavigationLink {
                        OnboardingSetup(finish: finish)
                    } label: {
                        Text("Get started").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .accessibilityIdentifier("onboarding.start")
                    NavigationLink("I have a backup") {
                        Form { RecoveryControls() }
                            .navigationTitle("Restore ledger")
                            .navigationBarTitleDisplayMode(.inline)
                    }
                    .font(.subheadline)
                    .controlSize(.large)
                    .accessibilityIdentifier("onboarding.restore")
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 12)
                .background(.background)
            }
        }
    }

    private func benefit(_ title: String, detail: String, symbol: String) -> some View {
        HStack(alignment: .top, spacing: 16) {
            Image(systemName: symbol)
                .font(.title2)
                .foregroundStyle(Color.accentColor)
                .frame(width: 32)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.headline)
                Text(detail).font(.subheadline).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct OnboardingSetup: View {
    @Environment(AppStore.self) private var store
    @State private var name = ""
    @State private var currency = (Locale.current.currency?.identifier).flatMap { Money.currencies.contains($0) ? $0 : nil } ?? "USD"
    let finish: (Bool) -> Void

    var body: some View {
        Form {
            Section {
                TextField("Name (optional)", text: $name)
                    .accessibilityIdentifier("onboarding.name")
                    .textContentType(.organizationName)
                    .submitLabel(.done)
                Picker("Currency", selection: $currency) {
                    ForEach(Money.currencies, id: \.self) { Text($0).tag($0) }
                }
            } header: {
                Text("Your coaching business")
            } footer: {
                Text("Choose the currency you use for lessons. It is locked once monetary records are added.")
            }
            Section {
                Button("Add first student", systemImage: "person.badge.plus") {
                    save(addStudent: true)
                }.disabled(store.busy)
                    .accessibilityIdentifier("onboarding.addStudent")
                Button("Explore the app first") {
                    save(addStudent: false)
                }.disabled(store.busy)
                    .accessibilityIdentifier("onboarding.explore")
            }
        }
        .navigationTitle("Make it yours")
        .navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
    }

    private func save(addStudent: Bool) {
        Task {
            let success = await store.mutate {
                try LedgerEngine.changeCurrency(currency, in: &$0)
                $0.settings.businessName = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
            }
            if success { finish(addStudent) }
        }
    }
}

struct RecoveryControls: View {
    @Environment(AppStore.self) private var store
    @State private var selecting = false
    @State private var pending: Data?
    @State private var confirming = false

    var body: some View {
        Section("Recovery") {
            Button("Restore from backup file") { selecting = true }.disabled(store.busy)
            Button("Recover previous local backup") {
                pending = nil
                confirming = true
            }.disabled(store.busy).accessibilityIdentifier("recovery.previous")
        }
        .fileImporter(isPresented: $selecting, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let accessed = url.startAccessingSecurityScopedResource()
                defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                let data = try Data(contentsOf: url)
                _ = try LedgerValidator.decode(data)
                pending = data; confirming = true
            } catch {
                let failure = error as NSError
                if failure.domain != NSCocoaErrorDomain || failure.code != NSUserCancelledError {
                    store.error = error.localizedDescription
                }
            }
        }
        .confirmationDialog(pending == nil ? "Recover the previous backup?" : "Replace your current ledger?",
                            isPresented: $confirming, titleVisibility: .visible) {
            Button(pending == nil ? "Recover previous backup" : "Restore backup", role: .destructive) {
                let data = pending
                pending = nil
                Task {
                    if let data { await store.recover(data) }
                    else { await store.recoverPrevious() }
                }
            }
            Button("Cancel", role: .cancel) { pending = nil }
        } message: { Text("Recent changes may be lost. The current file is preserved before replacement.") }
    }
}

struct SettingsView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var currency = "USD"
    @State private var appearance = Appearance.system
    @State private var document: LedgerBackup?
    @State private var exporting = false
    @State private var exportType: UTType = .json
    @State private var exportName = "coach-ledger-backup"

    var body: some View {
        Form {
            Section("Business") {
                TextField("Coach or business name", text: $name).accessibilityIdentifier("settings.name")
                if store.ledger.payments.isEmpty && store.ledger.packages.isEmpty && store.ledger.lessons.isEmpty &&
                    !store.ledger.students.contains(where: { $0.defaultRateMinor > 0 }) {
                    Picker("Currency", selection: $currency) {
                        ForEach(Money.currencies, id: \.self) { Text($0).tag($0) }
                    }.disabled(store.busy)
                } else {
                    LabeledContent("Currency", value: store.ledger.settings.currency)
                    Text("Currency is locked once money records exist.").font(.footnote).foregroundStyle(.secondary)
                }
                Picker("Appearance", selection: $appearance) {
                    Text("System").tag(Appearance.system)
                    Text("Light").tag(Appearance.light)
                    Text("Dark").tag(Appearance.dark)
                }.disabled(store.busy)
            }
            Section("Data") {
                Button("Export full backup") {
                    do { document = LedgerBackup(data: try store.backupData()); exportType = .json; exportName = "coach-ledger-backup"; exporting = true }
                    catch { store.error = error.localizedDescription }
                }
                Button("Export lessons CSV") {
                    exportCSV(LedgerExports.lessonsCSV(store.ledger), name: "coach-ledger-lessons")
                }
                Button("Export payments CSV") {
                    exportCSV(LedgerExports.paymentsCSV(store.ledger), name: "coach-ledger-payments")
                }
                Text("Exports may contain private information. Save them securely.").font(.footnote).foregroundStyle(.secondary)
            }
            RecoveryControls()
            Section("About") {
                Text("Coach Ledger")
                Text("Local-only • No account or network required").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(store.busy) }
            ToolbarItem(placement: .confirmationAction) {
                Button("Done") {
                    Task {
                        if await store.mutate({
                            try LedgerEngine.changeCurrency(currency, in: &$0)
                            $0.settings.businessName = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
                            $0.settings.appearance = appearance
                        }) { dismiss() }
                    }
                }.disabled(store.busy).accessibilityIdentifier("settings.done")
            }
        }
        .interactiveDismissDisabled(store.busy || name != store.ledger.settings.businessName ||
                                    currency != store.ledger.settings.currency || appearance != store.ledger.settings.appearance)
        .onAppear { loadSettings() }
        .onChange(of: store.ledger.settings) { _, _ in loadSettings() }
        .fileExporter(isPresented: $exporting, document: document, contentType: exportType, defaultFilename: exportName) { result in
            if case .failure(let error) = result { store.error = error.localizedDescription }
        }
    }

    private func loadSettings() {
        name = store.ledger.settings.businessName
        currency = store.ledger.settings.currency
        appearance = store.ledger.settings.appearance
    }

    private func exportCSV(_ value: String, name: String) {
        document = LedgerBackup(data: Data(value.utf8))
        exportType = .commaSeparatedText
        exportName = name
        exporting = true
    }
}

struct EditorFrame<Content: View>: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let title: String
    let save: String
    let canSave: Bool
    let action: () async -> Bool
    let content: Content

    init(title: String, save: String, canSave: Bool = true, action: @escaping () async -> Bool, @ViewBuilder content: () -> Content) {
        self.title = title
        self.save = save
        self.canSave = canSave
        self.action = action
        self.content = content()
    }

    var body: some View {
        Form { content }
            .disabled(store.busy)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(store.busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if store.busy { ProgressView() }
                    else {
                        Button(save) { Task { if await action() { dismiss() } } }
                            .fontWeight(.semibold)
                            .disabled(!canSave)
                            .accessibilityIdentifier("editor.save")
                    }
                }
            }
    }
}
