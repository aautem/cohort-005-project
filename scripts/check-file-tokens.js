// Fails when a file is too big for an agent to read and edit in one go.
// Tokens are estimated as bytes / 4, which is close enough for code.
//
// Usage:
//   node scripts/check-file-tokens.js <file>...  check these files (lint-staged)
//   node scripts/check-file-tokens.js            check every tracked file
//   node scripts/check-file-tokens.js --update   lower the baseline to match
//
// This is a ratchet. The files that were already over the limit are in
// scripts/token-baseline.json with their size. A file on that list may not
// grow, and every other file stays under MAX_TOKENS. Without the baseline, a
// one-line change to an old 14,000-token route forced a split of the whole
// route into the same pull request. The baseline only goes down: --update
// lowers entries and removes the files that are now under the limit.

import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";

const MAX_TOKENS = 5000;
const BYTES_PER_TOKEN = 4;
const BASELINE_FILE = "scripts/token-baseline.json";
const UPDATE_COMMAND = "npm run lint:tokens -- --update";

// Generated files that nobody edits by hand, and workflow files, which
// GitHub reads as one file each and which cannot be split.
const IGNORED = [
  /(^|\/)package-lock\.json$/,
  /^drizzle\//,
  /^\.github\/workflows\/[^/]+\.yml$/,
];

const HOW_TO_SPLIT = `
Do not delete code or squash it onto fewer lines to get under the limit.

How to split:
- Find the seams. Look for groups of functions, components, or tests that
  change together and share little with the rest of the file.
- Route modules (app/routes/*): keep the loader, action, and page component in
  the route file. Move the business logic into a module in app/modules/ and
  sub-components into their own files in app/components/.
- Logic that is already in a module (app/modules/<name>/): split it into more
  files under lib/. Keep the entry points (index.ts, index.server.ts) small. Do
  not add a barrel file. See app/modules/README.md.
- Tests: split by the behaviour under test, one file per area (for example
  <name>.refunds.test.ts, <name>.permissions.test.ts). Move shared fixtures
  into a fixtures file in the same tests/ folder.
- Scripts and seed data: move large data literals into their own files and
  import them.

When you are done, run \`npm run check\` and commit again.`;

const normalize = (file) =>
  file.replaceAll("\\", "/").replace(`${process.cwd()}/`, "");

const isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

const isBinary = (contents) => contents.subarray(0, 8000).includes(0);

/** The token count of a text file, or null for a binary or missing file. */
const tokensOf = (file) => {
  if (!isFile(file)) return null;
  const contents = readFileSync(file);
  if (isBinary(contents)) return null;
  return Math.ceil(contents.length / BYTES_PER_TOKEN);
};

const trackedFiles = () =>
  execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

const readBaseline = () => JSON.parse(readFileSync(BASELINE_FILE, "utf8"));

const writeBaseline = (baseline) => {
  const sorted = Object.fromEntries(
    Object.entries(baseline).sort(([a], [b]) => a.localeCompare(b))
  );
  writeFileSync(BASELINE_FILE, `${JSON.stringify(sorted, null, 2)}\n`);
};

/** One problem per file that breaks the ratchet. */
const problemsFor = (file, tokens, baseline) => {
  const allowed = baseline[file];
  if (allowed === undefined) {
    return tokens > MAX_TOKENS
      ? [`${file}: ~${tokens} tokens, over the ${MAX_TOKENS}-token limit.`]
      : [];
  }
  if (tokens === null) {
    return [`${file}: on the baseline but gone. Run \`${UPDATE_COMMAND}\`.`];
  }
  if (tokens > allowed) {
    return [
      `${file}: grew from ~${allowed} to ~${tokens} tokens. It is over the limit, so it may not grow. Move code out of it until it is ~${allowed} tokens or less.`,
    ];
  }
  if (tokens < allowed) {
    return [
      `${file}: shrank from ~${allowed} to ~${tokens} tokens. Run \`${UPDATE_COMMAND}\` to lower its baseline.`,
    ];
  }
  return [];
};

const update = (baseline) => {
  const next = {};
  for (const [file, allowed] of Object.entries(baseline)) {
    const tokens = tokensOf(file);
    if (tokens !== null && tokens > MAX_TOKENS) {
      next[file] = Math.min(allowed, tokens);
    }
  }
  writeBaseline(next);
  console.error(`Updated ${BASELINE_FILE}. Stage it with your change.`);
};

const check = (files, baseline) => {
  const problems = files
    .map(normalize)
    .filter((file) => !IGNORED.some((pattern) => pattern.test(file)))
    .flatMap((file) => problemsFor(file, tokensOf(file), baseline));
  if (problems.length === 0) return;
  console.error(`File size check failed (tokens = bytes / 4):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  if (problems.some((problem) => !problem.includes(UPDATE_COMMAND))) {
    console.error(HOW_TO_SPLIT);
  }
  process.exit(1);
};

const args = process.argv.slice(2);
const baseline = readBaseline();
if (args.includes("--update")) {
  update(baseline);
} else if (args.length > 0) {
  check(args, baseline);
} else {
  // A full run also visits every baseline entry, so a deleted file is caught.
  check([...new Set([...trackedFiles(), ...Object.keys(baseline)])], baseline);
}
