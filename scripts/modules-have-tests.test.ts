import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A module is behaviour behind an entry point a test can call. A module with
// no tests/ folder passes `lint:boundaries`, because its root files count as
// entry points, so this check is the one that notices. See
// app/modules/README.md.

const MODULES_ROOT = new URL("../app/modules/", import.meta.url);

const isTestFile = (name: string) => /\.test\.tsx?$/.test(name);

function moduleNames(): string[] {
  return readdirSync(MODULES_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function testFilesOf(name: string): string[] {
  try {
    return readdirSync(new URL(`${name}/tests/`, MODULES_ROOT), {
      recursive: true,
      encoding: "utf8",
    }).filter(isTestFile);
  } catch {
    return [];
  }
}

describe("app/modules", () => {
  it.each(moduleNames())("%s has a test file in its tests/ folder", (name) => {
    expect(testFilesOf(name)).not.toEqual([]);
  });
});
