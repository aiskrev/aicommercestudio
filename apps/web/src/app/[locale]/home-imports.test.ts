import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(process.cwd(), "src");
/** Every file under src, listed once: asking for each candidate separately is slow on a mounted folder. */
const TREE = new Set(readdirSync(SRC, { recursive: true, encoding: "utf8" }).map((file) => file.split(path.sep).join("/")));

/** The file behind an import, as the bundler finds it; null for a package. Paths are relative to src. */
function resolve(specifier: string, from: string): string | null {
  const base = specifier.startsWith("@/") ? specifier.slice(2) : specifier.startsWith(".") ? path.posix.join(path.posix.dirname(from), specifier) : null;
  if (base === null) return null;
  const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base].find((file) => TREE.has(file));
  if (!found) throw new Error(`${specifier} is not found from ${from}`);
  return found;
}

/** Types never reach the browser: `import type { A } from "x"` and `import { type A, type B } from "x"`. */
const withoutTypeImports = (code: string) =>
  code
    .replace(/^(?:import|export)\s+type\s[^;]*?from\s*["'][^"']+["'];?/gm, "")
    .replace(/^import\s*\{([^}]*)\}\s*from\s*["'][^"']+["'];?/gm, (statement, names: string) => (names.split(",").every((name) => !name.trim() || name.trim().startsWith("type ")) ? "" : statement));

const read = new Map<string, string[]>();
function specifiersIn(file: string): string[] {
  if (!/\.tsx?$/.test(file)) return []; // styles, pictures and data import nothing
  let found = read.get(file);
  if (!found) read.set(file, (found = ts.preProcessFile(withoutTypeImports(readFileSync(path.join(SRC, file), "utf8")), true, true).importedFiles.map((item) => item.fileName)));
  return found;
}

/** Everything a file brings along: its imports and theirs, also the ones that load later with `import()`. */
function importsOf(entry: string) {
  const files = new Set<string>([entry]);
  const packages = new Set<string>();
  for (const file of files) {
    for (const specifier of specifiersIn(file)) {
      const target = resolve(specifier, file);
      if (target) files.add(target);
      else packages.add(specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/"));
    }
  }
  return { files: [...files], packages: [...packages] };
}

const HEAVY: Record<string, RegExp> = {
  pdf: /pdf/i,
  charts: /(^|\/)charts?(\/|[.-])/i,
  admin: /(^|\/)admin(\/|-)/,
  crm: /(^|\/)(crm|opportunity|ops)-/,
  "client area": /^(components|app)\/(portal|account)\//,
};
const heavyIn = (files: string[]) => Object.entries(HEAVY).flatMap(([kind, pattern]) => files.filter((file) => pattern.test(file)).map((file) => `${kind}: ${file}`));

// The walk reads about 200 files: quick, except on a busy machine with a mounted folder.
describe("what the home page brings along", { timeout: 60_000 }, () => {
  // A new package here is a decision: look at its size first, then add it. `uqr` draws the QR code of the application band.
  it.each([
    ["app/[locale]/page.tsx", ["motion", "next", "react"]],
    ["app/[locale]/layout.tsx", ["motion", "next", "react", "uqr"]],
  ])("%s has no PDF, chart, admin, CRM or client area code", (entry, allowed) => {
    const { files, packages } = importsOf(entry);
    expect(files.length).toBeGreaterThan(50); // the walk really went through the page
    expect(heavyIn(files)).toEqual([]);
    expect(packages.filter((name) => !allowed.includes(name))).toEqual([]);
  });

  it("finds such code where it is", () => {
    expect(importsOf("app/[locale]/page.tsx").files).toEqual(expect.arrayContaining(["components/velora-home/VeloraHero.tsx", "components/velora-home/showcase-demos.tsx"]));
    expect(heavyIn(importsOf("components/tools/roi/RoiCalculator.tsx").files).join()).toMatch(/charts: /);
    expect(heavyIn(importsOf("components/admin/AdminShell.tsx").files).join()).toMatch(/admin: /);
    expect(heavyIn(["lib/crm-today.ts", "lib/quote-pdf.ts", "components/portal/Portal.tsx"])).toHaveLength(3);
  });
});
