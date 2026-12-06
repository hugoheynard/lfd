import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import ts from "typescript";

import { barrel, namesByAudience } from "../contracts-split/barrels.mjs";
import { faultsIn, packageOf, verdict } from "../gates/contracts-audiences.mjs";
import { workspacePackageDirs } from "../gates/lib/workspace-packages.mjs";

const NAMES = new Map([
  ["LoginMethod", "shop"],
  ["StaffAccess", "backoffice"],
  ["./journal-facts", "backoffice"],
]);

test("le paquet d'un spécificateur, sous-chemins compris", () => {
  assert.equal(packageOf("@lfd/contracts"), "@lfd/contracts");
  assert.equal(packageOf("@lfd/contracts/shop-values"), "@lfd/contracts");
  assert.equal(packageOf("@lfd/shop-contracts"), "@lfd/shop-contracts");
  assert.equal(packageOf("@lfd/contracts-x"), null);
  assert.equal(packageOf("@lfd/money"), null);
});

test("un nom partagé pris à @lfd/contracts ne coûte rien", () => {
  assert.deepEqual(faultsIn(`import { OrderView } from "@lfd/contracts";`, "shop", NAMES), []);
});

test("un nom d'audience pris à @lfd/contracts est une dette comptée", () => {
  const faults = faultsIn(`import type { LoginMethod } from "@lfd/contracts";`, "shop", NAMES);
  assert.deepEqual(
    faults.map((f) => [f.name, f.counted]),
    [["LoginMethod", true]],
  );
  const api = faultsIn(`import { StaffAccess, LoginMethod } from "@lfd/contracts";`, "api", NAMES);
  assert.deepEqual(
    api.map((f) => f.counted),
    [true, true],
  );
});

test("la boutique qui lit un contrat de l'équipe est refusée, par tout chemin", () => {
  assert.equal(
    faultsIn(`import { StaffAccess } from "@lfd/contracts";`, "shop", NAMES)[0].counted,
    false,
  );
  assert.equal(
    faultsIn(`import { X } from "@lfd/backoffice-contracts";`, "shop", NAMES)[0].counted,
    false,
  );
  assert.equal(
    faultsIn(`import { X } from "@lfd/contracts/journal-facts";`, "shop", NAMES).at(-1).counted,
    false,
  );
});

test("un paquet embarqué par les deux fronts n'importe que @lfd/contracts", () => {
  assert.equal(
    faultsIn(`import { X } from "@lfd/shop-contracts";`, "shared", NAMES)[0].counted,
    false,
  );
  assert.equal(
    faultsIn(`import { LoginMethod } from "@lfd/contracts";`, "shared", NAMES)[0].counted,
    false,
  );
});

test("un sous-chemin qui appartient à une audience déménage avec elle", () => {
  const faults = faultsIn(`import { F } from "@lfd/contracts/journal-facts";`, "backoffice", NAMES);
  assert.deepEqual(
    faults.map((f) => [f.name, f.counted]),
    [["@lfd/contracts/journal-facts", true]],
  );
});

test("la dette ne peut que baisser", () => {
  assert.deepEqual(verdict({ "a.ts": 2 }, { "a.ts": 2 }), { over: [], stale: [] });
  assert.deepEqual(verdict({ "a.ts": 3, "b.ts": 1 }, { "a.ts": 2 }), {
    over: ["a.ts", "b.ts"],
    stale: [],
  });
  assert.deepEqual(verdict({}, { "a.ts": 2 }), { over: [], stale: ["a.ts"] });
});

/**
 * Régression : le baril rangeait un nom selon le module que l'index cite (un
 * module de réexport « back-office »), et la boutique se voyait refuser une
 * valeur partagée qu'elle lisait légitimement.
 */
test("le baril range un nom selon le fichier qui le DÉCLARE, à travers les réexports", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "barrels-")));
  writeFileSync(join(root, "values.ts"), `export const CLOSED = "closed";`);
  writeFileSync(
    join(root, "staff.ts"),
    `export { CLOSED } from "./values";\nexport interface StaffView { id: string }`,
  );
  writeFileSync(
    join(root, "index.ts"),
    `export { CLOSED } from "./staff";\nexport type { StaffView } from "./staff";`,
  );
  const index = join(root, "index.ts");
  const program = ts.createProgram([index], { noEmit: true });
  const audience = { "values.ts": "shared", "staff.ts": "backoffice" };
  const names = namesByAudience(program, index, (file) => audience[file.slice(root.length + 1)]);
  assert.deepEqual(names, {
    shared: { values: ["CLOSED"], types: [] },
    backoffice: { values: [], types: ["StaffView"] },
  });
  assert.match(
    barrel(names.backoffice, "@lfd/contracts"),
    /export type \{\n {2}StaffView,\n\} from "@lfd\/contracts";/u,
  );
});

test("un dossier sans package.json regroupe des paquets, lus un niveau plus bas", () => {
  const root = mkdtempSync(join(tmpdir(), "workspace-"));
  for (const dir of [
    "packages/money",
    "packages/contracts/shared",
    "packages/contracts/shop",
    "packages/contracts/notes",
  ]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const dir of ["packages/money", "packages/contracts/shared", "packages/contracts/shop"]) {
    writeFileSync(join(root, dir, "package.json"), "{}");
  }
  mkdirSync(join(root, "packages/node_modules/x"), { recursive: true });
  writeFileSync(join(root, "packages/node_modules/x/package.json"), "{}");
  assert.deepEqual(
    workspacePackageDirs(root, "packages").map((d) => d.slice(root.length + 1)),
    ["packages/contracts/shared", "packages/contracts/shop", "packages/money"],
  );
  assert.deepEqual(workspacePackageDirs(root, "absent"), []);
});
