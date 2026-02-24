/**
 * @type {import('electron-builder').Configuration}
 */
module.exports = {
  electronVersion: require("electron/package.json").version,
  appId: "io.banter.desktop",
  productName: "Banter",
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
    notarize: true,
    extendInfo: {
      NSCameraUseContinuityCameraDeviceType: true,
    },
  },
  dmg: {
    artifactName: "${productName}-${version}-${arch}.dmg",
  },
  win: {
    target: ["nsis"],
    signtoolOptions: {
      sign: "./build/azure-sign.cjs",
      signingHashAlgorithms: ["sha256"],
    },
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
    name: "Banter",
    schemes: ["banter"],
  },
  publish: {
    provider: "s3",
    bucket: "banter-desktop-updates-654582602674",
    region: "us-east-1",
    path: "desktop-updates/prod",
    channel: "latest",
    acl: null,
  },
};
