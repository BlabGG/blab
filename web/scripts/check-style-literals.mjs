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
const diffRanges = baseRef === "HEAD"
  ? ["HEAD~1..HEAD", "HEAD"]
  : [`${baseRef}...HEAD`, `${baseRef}..HEAD`, "HEAD~1..HEAD", "HEAD"];

function runDiff(range) {
  try {
    return execSync(
      `git diff --unified=0 ${range} -- "app/**/*.tsx" "app/**/*.ts"`,
      { encoding: "utf8", stdio: "pipe" },
    );
  } catch (error) {
    const stderr = error && typeof error === "object" && "stderr" in error ? String(error.stderr || "") : "";
    const stdout = error && typeof error === "object" && "stdout" in error ? String(error.stdout || "") : "";
    const combined = `${stdout}${stderr}`;
    const recoverable = /no merge base|bad revision|unknown revision|ambiguous argument|not a valid object name/i.test(combined);
    if (recoverable) return null;
    throw error;
  }
}

let diff = "";
for (const range of diffRanges) {
  const out = runDiff(range);
  if (out !== null) {
    diff = out;
    break;
  }
}

const literalPattern = /^\+(?!\+\+\+).*(fontSize|padding|paddingTop|paddingBottom|paddingLeft|paddingRight|margin|marginTop|marginBottom|marginLeft|marginRight|gap|borderRadius)\s*:\s*"?[1-9][0-9]*/;
const matches = diff
  .split("\n")
  .map((line, i) => ({ line, lineNo: i + 1 }))
  .filter(({ line }) => literalPattern.test(line))
  .map(({ line, lineNo }) => `${lineNo}:${line}`);

if (matches.length > 0) {
  console.error("Found newly added hardcoded style literals. Use design tokens instead:");
  console.error(matches.join("\n"));
  process.exit(1);
}

console.log("UI token check passed.");
