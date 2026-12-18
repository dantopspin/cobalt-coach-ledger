# Coach Ledger — direct native rewrite (work in progress)

This is a separate implementation of the Lovable prototype. The original Expo files remain untouched on the migration branch. No React bridge, JavaScript runtime, server, external Swift package or generator is needed.

## Open and test

- Xcode 16 or later with an iOS 18+ SDK: open `native-ios/CoachLedger.xcodeproj`, select the CoachLedger scheme and an iPhone simulator, and Run.
- Core tests: from repository root, `swift test --package-path native-ios`.
- Unsigned simulator build: `xcodebuild -project native-ios/CoachLedger.xcodeproj -scheme CoachLedger -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`.
- Debug uses the separate bundle ID `app.cobaltcoachledger.dqqtnc.native` so it does not replace an installed Expo app. Release retains the original app ID; do not ship or install Release over an existing Expo app until exporting a backup and reviewing migration results.
- Device signing requires the user's Apple development team. App icon, signing, full device QA and StoreKit setup are deferred.

## Migration

Use the Expo app's full JSON backup export. The native app's Settings → Restore from backup file accepts the legacy version-1 ledger, validates references, amounts, unique IDs and capacity, then persists version 2 (with explicit refunds). Import is an explicit replacement, not a merge. The previous local file is retained before restore. Invalid or unknown formats are rejected without wiping existing data. Private student notes are included in full backups but not in student share summaries. Lessons and payments CSV exports are supported; the payment report has separate Received and Refunded columns. CSV is an export format, not a backup/import format.

## Architecture and decisions

- Pure Swift 6 `CoachLedgerCore` local package: Codable snapshots, integer minor units, one currency locked once money records exist, strict locale-aware ungrouped parsing, explicit refund events and deterministic package allocations.
- `LedgerDisk` actor serializes atomic file writes, blocks writes after read failure, validates the entire document and retains the previous valid disk snapshot. No background or cloud service. The app only publishes state after a successful commit.
- Native first-run welcome/setup and optional add-first-student flow; existing populated ledgers skip onboarding. Native SwiftUI 4-tab shell, navigation, native list/form actions, system menus, DatePicker, Picker, Stepper, searchable, ContentUnavailableView, ShareLink, and Swift Charts. System-native appearance on OS versions supported; no imitation Liquid Glass.
- SwiftUI toolbar create actions instead of an artificial fifth tab; global bottom accessory decision deferred. Cobalt theme applied; custom branded visual polish is not finished.
- Package price/count locked after payment or completion. Completed lesson terms are locked; explicit undo restores a scheduled lesson before correction. Cash payment and refund records retain their dates. Refunded money affects the refund period, not original receipt month.
- Allocation is deterministic in chronological lesson order. Undo/backdated completion can move a rounding cent between periods; reports intentionally reflect updated lesson history. No formal tax/accounting compliance claim.

## Remaining before release

Native compile/test in Xcode; UI tests and real-device check; data recovery fault injection beyond tests; onboarding UI and restored-ledger flow QA; polish, accessibility and larger text audits; stable Swift Charts currency display; CSV and student share output QA; reminders if useful; subscriptions/paywall, App Store assets/privacy declarations, performance profiling. Do not ship this branch as a production build.

The development host for this migration has no Swift/Xcode, so compilation and tests require the macOS validation workflow or local Xcode. The new tests have not been executed locally.
