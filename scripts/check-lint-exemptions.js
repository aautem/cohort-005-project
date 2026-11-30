// Fails when a file joins one of the size exemption lists in .oxlintrc.json.
// Those lists hold the files that were already over a size limit, and they
// only get shorter. A split that exempts its own new pieces keeps the old
// problem and hides it in more files.
//
// Usage: node scripts/check-lint-exemptions.js
// Compares with the merge base of HEAD and LINT_BASE (default origin/main).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const CONFIG = ".oxlintrc.json";
const BASE = process.env.LINT_BASE ?? "origin/main";
const SIZE_RULES = [
  "max-lines",
  "max-lines-per-function",
  "max-params",
  "max-depth",
];

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

// .oxlintrc.json is JSONC. Its comments are whole lines.
const parse = (text) =>
  JSON.parse(
    text
      .split("\n")
      .filter((line) => !/^\s*\/\//.test(line))
      .join("\n")
  );

/** For each size rule, the set of file patterns that turn it off. */
const exemptions = (config) => {
  const overrides = config.overrides ?? [];
  return new Map(
    SIZE_RULES.map((rule) => [
      rule,
      new Set(
        overrides
          .filter(({ rules = {} }) => rules[rule] === "off")
          .flatMap(({ files = [] }) => files)
      ),
    ])
  );
};

const baseConfig = () => {
  try {
    const mergeBase = git("merge-base", "HEAD", BASE).trim();
    return parse(git("show", `${mergeBase}:${CONFIG}`));
  } catch {
    return null;
  }
};

const base = baseConfig();
if (base === null) {
  console.error(
    `Skipped the exemption check: no merge base with ${BASE}. Set LINT_BASE to compare with another ref.`
  );
  process.exit(0);
}

const before = exemptions(base);
const after = exemptions(parse(readFileSync(CONFIG, "utf8")));
const added = SIZE_RULES.flatMap((rule) =>
  [...after.get(rule)]
    .filter((file) => !before.get(rule).has(file))
    .map((file) => `${rule}: ${file}`)
);

if (added.length > 0) {
  console.error(
    `These entries were added to a size exemption list in ${CONFIG}:\n`
  );
  for (const entry of added) console.error(`  ${entry}`);
  console.error(`
The lists only get shorter. Bring each file under the limit instead: extract
functions, components or modules until the rule passes without the entry.`);
  process.exit(1);
}
