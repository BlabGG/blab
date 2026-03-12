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
            dependencies: ["BlabCore", "BlabUI", "BlabNet"]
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
