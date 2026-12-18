# Coach Ledger — direct native rewrite (work in progress)

This is a separate implementation of the Lovable prototype. The original Expo files remain untouched on the migration branch. No React bridge, JavaScript runtime, server, external Swift package or generator is needed.

## Open and test

- Xcode 16 or later with an iOS 18+ SDK: open `native-ios/CoachLedger.xcodeproj`, select the CoachLedger scheme and an iPhone simulator, and Run.
- Core tests: from repository root, `swift test --package-path native-ios`.
- Unsigned simulator build: `xcodebuild -project native-ios/CoachLedger.xcodeproj -scheme CoachLedger -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`.
- Debug uses the separate bundle ID `app.cobaltcoachledger.dqqtnc.native` so it does not replace an installed Expo app. Release retains the original app ID; do not ship or install Release over an existing Expo app until exporting a backup and reviewing migration results.
- UI journeys: open the shared CoachLedger scheme, select an iPhone simulator, and choose Product → Test. The XCTest target exercises the real app and isolated on-device JSON persistence with a unique debug-only directory/defaults suite per test run. The test hook is excluded from Release. The GitHub Actions workflow runs core tests, the simulator build and UI tests, preserving the xcresult (including screen attachments).
- Device signing requires the user's Apple development team. App icon, signing, full device QA and StoreKit setup are deferred.

## Migration

Use the Expo app's full JSON backup export. The native app's Settings → Restore from backup file accepts the legacy version-1 ledger, validates references, amounts, unique IDs and capacity, then persists version 2 (with explicit refunds). Import is an explicit replacement, not a merge. The previous local file is retained before restore. Invalid or unknown formats are rejected without wiping existing data. Private student notes are included in full backups but not in student share summaries. Lessons and payments CSV exports are supported; the payment report has separate Received and Refunded columns. CSV is an export format, not a backup/import format.

## Architecture and decisions

- Pure Swift 6 `CoachLedgerCore` local package: Codable snapshots, integer minor units, one currency locked once money records exist, strict locale-aware ungrouped parsing, explicit refund events and deterministic package allocations.
- `LedgerDisk` actor serializes atomic file writes, blocks writes after read failure, validates the entire document and retains the previous valid disk snapshot. No background or cloud service. The app only publishes state after a successful commit.
- Native first-run welcome/setup and optional add-first-student flow; existing populated ledgers skip onboarding. Native SwiftUI 4-tab shell, navigation, native list/form actions, system menus, DatePicker, Picker, Stepper, searchable, ContentUnavailableView, ShareLink, and Swift Charts. System-native appearance on OS versions supported; no imitation Liquid Glass.
- SwiftUI toolbar create actions instead of an artificial fifth tab. Today prioritizes the daily schedule; empty-state actions help create the first student. Native progress bars, accessible layouts, form validation and SF system fonts retain the white/cobalt direction. No new custom navigation or dependencies.
- Payment entry from a lesson explicitly retains the lesson target; this prevents payments being accidentally applied to another open record. Settings drafts save together on Done; currency is visibly locked once the engine locks it. Student lesson history includes dates and separates scheduled from completed/cancelled lessons.
- Package price/count locked after payment or completion. Completed lesson terms are locked; explicit undo restores a scheduled lesson before correction. Cash payment and refund records retain their dates. Refunded money affects the refund period, not original receipt month.
- Weekly recurrences follow the selected local calendar (preserving the wall-clock hour across ordinary daylight-saving changes). Exact series retries are no-ops; a different occurrence count or partially edited series is rejected. Intentional schedule overlaps remain allowed with warnings.
- Aggregate balances reuse a flat payment/refund map; date ordering parses each lesson once. No persistent indexes or extra dependencies.
- A stale/failed disk read invalidates the write lease. The existing recovery screen lets a user reopen or restore rather than retrying from potentially stale state. A valid replaced primary becomes the previous backup; corrupt primary bytes and displaced older snapshots are retained as local recovery files. Per-file writes are atomic; this is not a multi-file transaction, durable fsync guarantee, or external backup service.
- V1 imports cannot silently discard unexpected refund history. V2 remains the schema version; no migration is required for existing V2 data.
- Allocation is deterministic in chronological lesson order. Undo/backdated completion can move a rounding cent between periods; reports intentionally reflect updated lesson history. No formal tax/accounting compliance claim.

## Remaining before release

Real-device checks, manual accessibility and larger text/appearance audits, backup import/recovery UI QA, device-level storage and failure testing; CSV and student share output QA; reminders if useful; subscriptions/paywall, App Store assets/privacy declarations, performance profiling. Do not ship this branch as a production build.

The development host for this migration has no Swift/Xcode, so compilation and tests require the macOS validation workflow or local Xcode. The new tests have not been executed locally.
