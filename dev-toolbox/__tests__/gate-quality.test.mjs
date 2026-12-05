import { test } from "node:test";
import assert from "node:assert/strict";

import { flagCalls, foreignSymbols, usesReport, verdict } from "../gates/gate-quality.mjs";

const GOOD = [
  'import { flag } from "./lib/report.mjs";',
  'flag({ file, line: 3, message: "x" });',
  "// sans ligne : entrée de liste admise devenue inutile",
  'flag({ file, message: "y" });',
].join("\n");

const gate = (name, extra = {}) => ({ name, script: `g/${name}.mjs`, doc: "d.md", ...extra });

test("symboles étrangers : chacun avec sa ligne", () => {
  assert.deepEqual(foreignSymbols("ok\n✖ a\n✅ b"), [
    { line: 2, symbol: "✖" },
    { line: 3, symbol: "✅" },
  ]);
  assert.deepEqual(foreignSymbols("✗ ✓"), []);
});

test("un appel flag() : avec line, excusé, ou fautif", () => {
  const calls = flagCalls(`${GOOD}\nflag({ file, message: "z" });`);
  assert.deepEqual(
    calls.map((c) => [c.hasLine, c.excused]),
    [
      [true, false],
      [false, true],
      [false, false],
    ],
  );
});

test("ni la déclaration ni la doc de flag ne comptent comme un appel", () => {
  assert.deepEqual(flagCalls("export function flag({ file }) {}\n * flag({ file })"), []);
});

test("usesReport : il faut l'import ET un appel", () => {
  assert.ok(usesReport(GOOD));
  assert.ok(!usesReport("flag({ file, line: 1 })"));
  assert.ok(!usesReport('import { OK } from "./lib/report.mjs";'));
});

test("une porte en règle passe", () => {
  assert.deepEqual(verdict([gate("a")], new Map([["g/a.mjs", GOOD]]), { doc: [], flag: [] }), []);
});

test("refuse : sans doc, sans flag, flag sans ligne, symbole étranger", () => {
  const messages = verdict(
    [gate("a", { doc: undefined }), gate("b")],
    new Map([
      ["g/a.mjs", GOOD],
      ["g/b.mjs", 'console.error("✖ x");\nflag({ file });'],
    ]),
    { doc: [], flag: [] },
  ).map((f) => f.message);
  assert.ok(messages.some((m) => /a : sans `doc`/.test(m)));
  assert.ok(messages.some((m) => /symbole ✖/.test(m)));
  assert.ok(messages.some((m) => /ne signale pas par flag/.test(m)));
  assert.ok(messages.some((m) => /flag\(\) sans `line`/.test(m)));
});

test("la dette ne peut que décroître : une porte en règle encore inscrite échoue", () => {
  const messages = verdict([gate("a")], new Map([["g/a.mjs", GOOD]]), {
    doc: ["a"],
    flag: ["a", "disparue"],
  }).map((f) => f.message);
  assert.ok(messages.some((m) => /a a sa `doc`/.test(m)));
  assert.ok(messages.some((m) => /a signale par flag/.test(m)));
  assert.ok(messages.some((m) => /« disparue » n'est plus une porte/.test(m)));
});

test("une porte inscrite en dette passe tant qu'elle y est", () => {
  assert.deepEqual(
    verdict([gate("a", { doc: undefined })], new Map([["g/a.mjs", "console.log(1)"]]), {
      doc: ["a"],
      flag: ["a"],
    }),
    [],
  );
});

test("une porte par commande n'a pas de script à lire", () => {
  assert.deepEqual(
    verdict([{ name: "c", command: ["pnpm"], doc: "d.md" }], new Map(), { doc: [], flag: [] }),
    [],
  );
});
