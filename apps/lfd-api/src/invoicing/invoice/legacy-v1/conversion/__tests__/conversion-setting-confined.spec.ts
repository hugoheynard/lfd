import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * **La variable qui ouvre l'exception d'`invoice_immutable` ne sort pas de
 * l'outil** (`plan-bloc-invoicing.md`, § 5.3) : on la cherche dans tout
 * `src/`, et elle n'apparaît que dans `legacy-v1/conversion/`, que rien de
 * servi n'importe. Un chemin de l'API qui la poserait pourrait réécrire une
 * pièce émise.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const CONVERSION = dirname(HERE);
const SRC = join(CONVERSION, "..", "..", "..", "..");
// Écrite en deux morceaux : ce fichier-ci ne doit pas se trouver lui-même.
const SETTING = ["lfd", "invoice_body_conversion"].join(".");

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("la variable de session de la conversion", () => {
  it("n'apparaît dans src/ que sous legacy-v1/conversion/", () => {
    const carriers = filesUnder(SRC)
      .filter((file) => file.endsWith(".ts"))
      .filter((file) => readFileSync(file, "utf8").includes(SETTING))
      .map((file) => relative(SRC, file));
    expect(carriers.length).toBeGreaterThan(0);
    expect(carriers.filter((file) => !file.startsWith(relative(SRC, CONVERSION)))).toEqual([]);
  });

  it("aucun module de src/ n'importe l'outil", () => {
    const importers = filesUnder(SRC)
      .filter((file) => file.endsWith(".module.ts"))
      .filter((file) => readFileSync(file, "utf8").includes("legacy-v1/conversion"));
    expect(importers).toEqual([]);
  });
});
