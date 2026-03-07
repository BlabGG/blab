// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "BlabPackages",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        .library(name: "BlabCore", targets: ["BlabCore"]),
        .library(name: "BlabUI", targets: ["BlabUI"]),
        .library(name: "BlabFeatures", targets: ["BlabFeatures"]),
    ],
    targets: [
        .target(name: "BlabCore"),
        .target(
            name: "BlabUI",
            dependencies: ["BlabCore"]
        ),
        .target(
            name: "BlabFeatures",
            dependencies: ["BlabCore", "BlabUI"]
        ),
        .testTarget(
            name: "BlabCoreTests",
            dependencies: ["BlabCore"]
        ),
        .testTarget(
            name: "BlabFeaturesTests",
            dependencies: ["BlabFeatures"]
        ),
    ]
)
