import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { bars } from "@/bars";

const ROOT = join(__dirname, "..", "..");
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  ".atl",
  ".convex",
  "docs",
  "odd",
  "bars",
  "test-results",
  "playwright-report",
  "_generated",
]);
const CODE = /\.(ts|tsx|js|mjs|cjs|css|json|html|md|yml|yaml)$/;

function codeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : codeFiles(path);
    return CODE.test(entry.name) && entry.name !== "package-lock.json" ? [path] : [];
  });
}

const files = codeFiles(ROOT).map((path) => ({
  path: relative(ROOT, path).split(sep).join("/"),
  text: readFileSync(path, "utf8"),
}));

describe("brand literals live only in bars/", () => {
  it("scans the source tree", () => {
    expect(files.some((f) => f.path === "app/layout.tsx")).toBe(true);
  });

  const names = Object.values(bars).map(({ bar }) => bar.nombre);
  it.each(names)("no file outside bars/ mentions %s", (name) => {
    const needle = name.toLowerCase();
    const offenders = files.filter((f) => f.text.toLowerCase().includes(needle)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("no UI file hard-codes a hex color", () => {
    const hex = /#[0-9a-f]{3,8}\b/i;
    const ui = files.filter(
      (f) => /^(app|components|lib)\//.test(f.path) && !f.path.endsWith(".test.ts") && hex.test(f.text),
    );
    expect(ui.map((f) => f.path)).toEqual([]);
  });
});
