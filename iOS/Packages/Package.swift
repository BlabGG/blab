// swift-tools-version: 6.2

import PackageDescription

let package = Package(
    name: "BlabPackages",
    platforms: [
        .iOS(.v26),
        .macOS(.v26),
    ],
    products: [
        .library(name: "BlabCore", targets: ["BlabCore"]),
        .library(name: "BlabUI", targets: ["BlabUI"]),
        .library(name: "BlabNet", targets: ["BlabNet"]),
        .library(name: "BlabFeatures", targets: ["BlabFeatures"]),
    ],
    dependencies: [
        .package(url: "https://github.com/livekit/client-sdk-swift.git", from: "2.13.0"),
    ],
    targets: [
        .target(name: "BlabCore"),
        .target(
            name: "BlabUI",
            dependencies: ["BlabCore"],
            resources: [.process("Resources")]
        ),
        .target(
            name: "BlabNet",
            dependencies: ["BlabCore"]
        ),
        .target(
            name: "BlabFeatures",
            dependencies: [
                "BlabCore",
                "BlabUI",
                "BlabNet",
                .product(name: "LiveKit", package: "client-sdk-swift"),
            ],
            resources: [.process("Resources")]
        ),
        .testTarget(
            name: "BlabCoreTests",
            dependencies: ["BlabCore"]
        ),
        .testTarget(
            name: "BlabNetTests",
            dependencies: ["BlabNet"]
        ),
        .testTarget(
            name: "BlabFeaturesTests",
            dependencies: ["BlabFeatures"]
        ),
    ]
)
