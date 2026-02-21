import { execSync } from "node:child_process";

const candidateBaseRefs = [
  process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "",
  "origin/main",
  "HEAD~1",
].filter(Boolean);

function resolveBaseRef() {
  for (const ref of candidateBaseRefs) {
    try {
      execSync(`git rev-parse --verify ${ref}`, { stdio: "pipe" });
      return ref;
    } catch {
      // Try next candidate.
    }
  }
  return "HEAD";
}

const baseRef = resolveBaseRef();
const diffRange = baseRef === "HEAD" ? "HEAD" : `${baseRef}...HEAD`;
const rgPattern =
  String.raw`^\+.*\b(?:fontSize|padding|paddingTop|paddingBottom|paddingLeft|paddingRight|margin|marginTop|marginBottom|marginLeft|marginRight|gap|borderRadius)\s*:\s*"?[1-9]\d*`;
const command = `git diff --unified=0 ${diffRange} -- "app/**/*.tsx" "app/**/*.ts" | rg --line-number --no-heading '${rgPattern}'`;

try {
  const output = execSync(command, { encoding: "utf8", stdio: "pipe" }).trim();
  if (!output) {
    console.log("UI token check passed.");
    process.exit(0);
  }

  console.error("Found newly added hardcoded style literals. Use design tokens instead:");
  console.error(output);
  process.exit(1);
} catch (error) {
  const stderr = error && typeof error === "object" && "stderr" in error ? String(error.stderr || "") : "";
  const stdout = error && typeof error === "object" && "stdout" in error ? String(error.stdout || "") : "";
  const combined = `${stdout}${stderr}`.trim();

  if (combined.length === 0) {
    console.log("UI token check passed.");
    process.exit(0);
  }

  console.error("Found newly added hardcoded style literals. Use design tokens instead:");
  console.error(combined);
  process.exit(1);
}
