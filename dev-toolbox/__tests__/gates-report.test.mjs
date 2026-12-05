import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { annotation, lineAt, located } from "../gates/lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

test("un endroit : chemin:ligne, chemin:ligne:colonne, ou le chemin seul", () => {
  assert.equal(located("apps/a.ts", 12), "apps/a.ts:12");
  assert.equal(located("apps/a.ts", 12, 4), "apps/a.ts:12:4");
  assert.equal(located("apps/a.ts"), "apps/a.ts");
});

test("un chemin absolu se dit relatif à la racine", () => {
  assert.equal(located(`${ROOT}apps/a.ts`, 3), "apps/a.ts:3");
});

test("la ligne d'une position compte les retours à la ligne qui la précèdent", () => {
  const text = "a\nbb\nccc";
  assert.equal(lineAt(text, 0), 1);
  assert.equal(lineAt(text, 2), 2);
  assert.equal(lineAt(text, text.indexOf("ccc")), 3);
});

test("l'annotation GitHub échappe le message et le chemin", () => {
  assert.equal(
    annotation({ file: "apps/a,b.ts", line: 7, message: "100%\nsuite" }),
    "::error file=apps/a%2Cb.ts,line=7::100%25%0Asuite",
  );
  assert.equal(annotation({ file: "apps/a.ts", message: "x" }), "::error file=apps/a.ts::x");
});
