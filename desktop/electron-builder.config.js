/**
 * @type {import('electron-builder').Configuration}
 */
module.exports = {
  electronVersion: require("electron/package.json").version,
  appId: "io.blab.desktop",
  productName: "Blab",
  directories: {
    buildResources: "build",
    output: "release",
  },
  files: ["out/**/*"],
  mac: {
    target: ["dmg", "zip"],
    category: "public.app-category.social-networking",
    darkModeSupport: true,
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    extendInfo: {
      NSCameraUseContinuityCameraDeviceType: true,
      NSAudioCaptureUsageDescription:
        "Blab needs audio capture access to include system audio when sharing your screen.",
    },
  },
  dmg: {
    artifactName: "${productName}-${version}-${arch}.dmg",
  },
  win: {
    target: ["nsis"],
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    artifactName: "${productName}-${version}-setup.exe",
  },
  linux: {
    target: ["AppImage", "deb"],
    category: "Network;Chat",
  },
  protocols: {
    name: "Blab",
    schemes: ["blab"],
  },
};
