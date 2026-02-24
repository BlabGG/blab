const { execFileSync } = require("child_process");
const path = require("path");
const fs = require("fs");

function findSignTool() {
  const kitsRoot = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
  if (!fs.existsSync(kitsRoot)) {
    throw new Error("Windows SDK not found");
  }
  const versions = fs
    .readdirSync(kitsRoot)
    .filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
    .sort()
    .reverse();
  for (const version of versions) {
    const signtool = path.join(kitsRoot, version, "x64", "signtool.exe");
    if (fs.existsSync(signtool)) return signtool;
  }
  throw new Error("signtool.exe not found in Windows SDK");
}

exports.default = async function sign(configuration) {
  if (!process.env.AZURE_TENANT_ID) {
    console.log("Azure Trusted Signing: skipping (no credentials)");
    return;
  }

  const dlibPath = process.env.TRUSTED_SIGNING_DLIB_PATH;
  if (!dlibPath) {
    throw new Error("TRUSTED_SIGNING_DLIB_PATH environment variable not set");
  }

  const signtool = findSignTool();
  const metadataPath = path.join(__dirname, "trusted-signing-metadata.json");

  fs.writeFileSync(
    metadataPath,
    JSON.stringify({
      Endpoint: process.env.AZURE_ENDPOINT,
      CodeSigningAccountName: process.env.AZURE_CODE_SIGNING_NAME,
      CertificateProfileName: process.env.AZURE_CERT_PROFILE_NAME,
    }),
  );

  try {
    console.log(`Signing: ${configuration.path}`);
    execFileSync(
      signtool,
      [
        "sign",
        "/v",
        "/fd",
        "SHA256",
        "/tr",
        "http://timestamp.acs.microsoft.com",
        "/td",
        "SHA256",
        "/dlib",
        dlibPath,
        "/dmdf",
        metadataPath,
        configuration.path,
      ],
      { stdio: "inherit" },
    );
  } finally {
    if (fs.existsSync(metadataPath)) {
      fs.unlinkSync(metadataPath);
    }
  }
};
