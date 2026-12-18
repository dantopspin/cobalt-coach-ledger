import SwiftUI
import Observation
import UniformTypeIdentifiers
import CoachLedgerCore

enum AppRoute: Identifiable {
    case student(Student?)
    case lesson(student: String?, date: Date, existing: Lesson?)
    case package(student: String, existing: LessonPackage?)
    case payment(student: String?)
    case refund(Payment)
    case settings

    var id: String {
        switch self {
        case .student(let student): "student-\(student?.id ?? "new")"
        case .lesson(_, _, let lesson): "lesson-\(lesson?.id ?? "new")"
        case .package(let student, let package): "package-\(package?.id ?? student)"
        case .payment(let student): "payment-\(student ?? "new")"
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
    private let disk = LedgerDisk(directory: URL.applicationSupportDirectory.appendingPathComponent("CoachLedger", isDirectory: true))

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
            self.error = error.localizedDescription; errorTick += 1
            return false
        }
    }

    func backupData() throws -> Data { try LedgerValidator.encode(ledger) }

    func recover(_ data: Data) async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do {
            ledger = try await disk.restore(data)
            ready = true; startupError = nil; successTick += 1
        } catch { self.error = error.localizedDescription; errorTick += 1 }
    }

    func recoverPrevious() async {
        do { await recover(try await disk.previousBackup()) }
        catch { self.error = error.localizedDescription; errorTick += 1 }
    }
}

enum Brand {
    static let cobalt = Color(red: 40/255.0, green: 85/255.0, blue: 232/255.0)
    static let cobaltDark = Color(red: 124/255.0, green: 151/255.0, blue: 1)
    static let spacing: CGFloat = 8
    static let margin: CGFloat = 20
    static let corner: CGFloat = 16
}

struct LedgerBackup: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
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
    @State private var store = AppStore()
    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .preferredColorScheme(store.ledger.settings.appearance == .light ? .light : store.ledger.settings.appearance == .dark ? .dark : nil)
        }
    }
}

struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        @Bindable var store = store
        Group {
            if store.ready {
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
                case .payment(let student): PaymentEditor(studentId: student)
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

struct RecoveryControls: View {
    @Environment(AppStore.self) private var store
    @State private var selecting = false
    @State private var pending: Data?
    @State private var confirmImport = false
    @State private var confirmPrevious = false

    var body: some View {
        Section("Recovery") {
            Button("Restore from backup file") { selecting = true }.disabled(store.busy)
            Button("Recover previous local backup") { confirmPrevious = true }.disabled(store.busy)
        }
        .fileImporter(isPresented: $selecting, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let accessed = url.startAccessingSecurityScopedResource()
                defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                let data = try Data(contentsOf: url)
                _ = try LedgerValidator.decode(data)
                pending = data; confirmImport = true
            } catch { store.error = error.localizedDescription }
        }
        .confirmationDialog("Replace your current ledger?", isPresented: $confirmImport, titleVisibility: .visible) {
            Button("Restore backup", role: .destructive) {
                if let data = pending { Task { await store.recover(data) } }
                pending = nil
            }
            Button("Cancel", role: .cancel) { pending = nil }
        } message: { Text("The current file is preserved on this device before replacement.") }
        .confirmationDialog("Recover the previous backup?", isPresented: $confirmPrevious, titleVisibility: .visible) {
            Button("Recover previous backup", role: .destructive) { Task { await store.recoverPrevious() } }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Recent changes may be lost. The current file is preserved before replacement.") }
    }
}

struct SettingsView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var document: LedgerBackup?
    @State private var exporting = false

    var body: some View {
        Form {
            Section("Business") {
                TextField("Coach or business name", text: $name)
                Button("Save name") {
                    Task { await store.mutate { $0.settings.businessName = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80)) } }
                }.disabled(store.busy)
                Picker("Currency", selection: Binding(get: { store.ledger.settings.currency }, set: { value in
                    Task { await store.mutate { try LedgerEngine.changeCurrency(value, in: &$0) } }
                })) {
                    ForEach(Money.currencies, id: \.self) { Text($0).tag($0) }
                }.disabled(store.busy)
                Picker("Appearance", selection: Binding(get: { store.ledger.settings.appearance }, set: { value in
                    Task { await store.mutate { $0.settings.appearance = value } }
                })) {
                    Text("System").tag(Appearance.system)
                    Text("Light").tag(Appearance.light)
                    Text("Dark").tag(Appearance.dark)
                }.disabled(store.busy)
            }
            Section("Data") {
                Button("Export full backup") {
                    do { document = LedgerBackup(data: try store.backupData()); exporting = true }
                    catch { store.error = error.localizedDescription }
                }
                Text("Backups include private notes. Save them securely.").font(.footnote).foregroundStyle(.secondary)
            }
            RecoveryControls()
            Section("About") {
                Text("Coach Ledger")
                Text("Local-only • No account or network required").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
        .onAppear { name = store.ledger.settings.businessName }
        .fileExporter(isPresented: $exporting, document: document, contentType: .json, defaultFilename: "coach-ledger-backup") { result in
            if case .failure(let error) = result { store.error = error.localizedDescription }
        }
    }
}

struct EditorFrame<Content: View>: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let title: String
    let save: String
    let action: () async -> Bool
    let content: Content

    init(title: String, save: String, action: @escaping () async -> Bool, @ViewBuilder content: () -> Content) {
        self.title = title
        self.save = save
        self.action = action
        self.content = content()
    }

    var body: some View {
        Form { content }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(store.busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if store.busy { ProgressView() }
                    else { Button(save) { Task { if await action() { dismiss() } } }.fontWeight(.semibold) }
                }
            }
    }
}
