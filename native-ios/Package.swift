// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "CoachLedgerCore",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "CoachLedgerCore", targets: ["CoachLedgerCore"])],
    targets: [
        .target(name: "CoachLedgerCore"),
        .testTarget(name: "CoachLedgerCoreTests", dependencies: ["CoachLedgerCore"])
    ],
    swiftLanguageModes: [.v6]
)
