// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "SleepEaseCore",
    platforms: [
        .macOS(.v13),
        .iOS(.v17)
    ],
    products: [
        .library(name: "SleepEaseCore", targets: ["SleepEaseCore"]),
        .executable(name: "SleepEaseCoreChecks", targets: ["SleepEaseCoreChecks"])
    ],
    targets: [
        .target(
            name: "SleepEaseCore",
            path: "SleepEase/Sources/SleepEaseCore"
        ),
        .executableTarget(
            name: "SleepEaseCoreChecks",
            dependencies: ["SleepEaseCore"],
            path: "SleepEase/Checks"
        ),
        .testTarget(
            name: "SleepEaseCoreTests",
            dependencies: ["SleepEaseCore"],
            path: "SleepEase/Tests/SleepEaseCoreTests"
        )
    ]
)
