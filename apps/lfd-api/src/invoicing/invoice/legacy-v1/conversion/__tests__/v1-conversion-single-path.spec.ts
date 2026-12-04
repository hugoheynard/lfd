import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * **Un seul chemin d'écriture de la conversion** (`plan-conversion-au-back-office.md`,
 * § 2.1). La variable de session qui ouvre l'exception d'`invoice_immutable`
 * ne sort pas de l'écrivain ; l'écrivain n'a qu'un appelant, le handler de
 * `ApplyV1ConversionCommand`, derrière l'interrupteur, le calendrier et
 * l'essai propre ; aucun module hors du bloc ne monte la conversion ; et
 * l'outil en ligne de commande ne fait que relire. Un second chemin pourrait
 * réécrire une pièce émise sans aucune de ces gardes.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const CONVERSION = dirname(HERE);
const SRC = join(CONVERSION, "..", "..", "..", "..");
const TOOL = join(SRC, "..", "prisma", "invoicing-convert-v1.ts");
// Écrits en morceaux : ce fichier-ci ne doit pas se trouver lui-même.
const SETTING = ["lfd", "invoice_body_conversion"].join(".");
const CONVERTER = ["V1Body", "Converter"].join("");
const WRITER = ["V1Conversion", "Writer"].join("");
const CONVERT_CALL = [".convert", "All("].join("");

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Les fichiers servis (hors tests) de `src/` qui contiennent `needle`, relatifs à la conversion. */
function servedCarriers(needle: string): string[] {
  return filesUnder(SRC)
    .filter((file) => file.endsWith(".ts") && !file.includes("__tests__"))
    .filter((file) => readFileSync(file, "utf8").includes(needle))
    .map((file) => relative(CONVERSION, file))
    .sort();
}

describe("la conversion des pièces v1 — un seul chemin d'écriture", () => {
  it("la variable de session n'apparaît que dans l'écrivain", () => {
    expect(servedCarriers(SETTING)).toEqual(["v1-conversion-writer.ts"]);
  });

  it("l'écrivain n'est branché que par les fournisseurs du bloc", () => {
    expect(servedCarriers(WRITER)).toEqual([
      "v1-conversion-writer.ts",
      "v1-conversion.providers.ts",
    ]);
  });

  it("le port d'écriture n'a qu'un appelant : le handler de la conversion", () => {
    expect(servedCarriers(CONVERT_CALL)).toEqual([
      "application/commands/apply-v1-conversion.handler.ts",
    ]);
    expect(servedCarriers(CONVERTER)).toEqual([
      "application/commands/apply-v1-conversion.handler.ts",
      "domain/ports/v1-body-converter.ts",
      "v1-conversion-writer.ts",
      "v1-conversion.providers.ts",
    ]);
  });

  it("aucun module hors du bloc ne monte la conversion", () => {
    const mounting = filesUnder(SRC)
      .filter((file) => file.endsWith(".module.ts"))
      .filter((file) => readFileSync(file, "utf8").includes("legacy-v1/conversion"))
      .map((file) => relative(SRC, file));
    expect(mounting).toEqual(["invoicing/invoicing.module.ts"]);
  });

  it("l'outil en ligne de commande ne fait que relire", () => {
    const tool = readFileSync(TOOL, "utf8");
    expect([WRITER, CONVERTER, SETTING].filter((needle) => tool.includes(needle))).toEqual([]);
  });
});
