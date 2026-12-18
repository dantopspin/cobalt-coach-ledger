import Foundation

/// One serialized writer. A failed read never authorizes a subsequent save.
/// View state changes only after commit finishes successfully.
public actor LedgerDisk {
    public nonisolated let directory: URL
    public nonisolated var file: URL { directory.appendingPathComponent("ledger.json") }
    public nonisolated var backup: URL { directory.appendingPathComponent("ledger-previous.json") }
    private var opened: Ledger?
    private var originalBytes: Data?

    public init(directory: URL) { self.directory = directory }

    private func readOptional(_ url: URL) throws -> Data? {
        do { return try Data(contentsOf: url) }
        catch {
            let failure = error as NSError
            if failure.domain == NSCocoaErrorDomain && failure.code == NSFileReadNoSuchFileError { return nil }
            throw error
        }
    }

    private func write(_ data: Data, to url: URL) throws {
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: .atomic)
        #endif
    }

    public func open() throws -> Ledger {
        opened = nil; originalBytes = nil
        let data = try readOptional(file)
        if let data {
            let ledger = try LedgerValidator.decode(data)
            opened = ledger; originalBytes = data
            return ledger
        }
        // A missing primary with an existing backup is a recovery state, not a new account.
        guard try readOptional(backup) == nil else { throw LedgerError.invalid("The primary ledger is missing. Recover the previous backup before continuing.") }
        let empty = Ledger()
        opened = empty
        return empty
    }

    public func commit(expected: Ledger, next: Ledger) throws {
        guard let opened else { throw LedgerError.notReady }
        guard opened == expected else { throw LedgerError.stale }
        let encoded = try LedgerValidator.encode(next)
        let currentBytes = try readOptional(file)
        guard currentBytes == originalBytes else { throw LedgerError.stale }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if let currentBytes { try write(currentBytes, to: backup) }
        try write(encoded, to: file)
        self.opened = next; originalBytes = encoded
    }

    public func previousBackup() throws -> Data {
        guard let data = try readOptional(backup) else { throw LedgerError.invalid("No previous backup is available.") }
        _ = try LedgerValidator.decode(data)
        return data
    }

    /// Explicit replacement only. Validate the candidate first; retain the old bytes (even corrupt ones) before replacing.
    public func restore(_ data: Data) throws -> Ledger {
        let next = try LedgerValidator.decode(data)
        let encoded = try LedgerValidator.encode(next)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if let previous = try readOptional(file) {
            let saved = directory.appendingPathComponent("recovery-\(UUID().uuidString).json")
            try write(previous, to: saved)
        }
        try write(encoded, to: file)
        opened = next; originalBytes = encoded
        return next
    }
}
