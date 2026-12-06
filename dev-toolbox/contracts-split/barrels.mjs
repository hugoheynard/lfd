#!/usr/bin/env node
/**
 * Les barils de `@lfd/shop-contracts` et `@lfd/backoffice-contracts`, dérivés de
 * la répartition par audience.
 *
 * Lot D3 de `documentation/ci-cd/plan-decoupage-contracts.md`. Tant que les
 * fichiers vivent dans `@lfd/contracts` (`packages/contracts/shared/`), les deux
 * paquets neufs ne font que RÉEXPORTER les noms de leur audience : l'ancien
 * chemin d'import et le nouveau marchent tous les deux, et les fronts basculent
 * un fichier à la fois (D4). D5 inversera : la source déménagera, et c'est
 * `@lfd/contracts` qui perdra ces noms.
 *
 * Chaque nom suit le fichier qui le DÉCLARE, pas le module que l'index cite.
 *
 * Le baril se DÉRIVE, il ne s'écrit pas : `index.ts` de `shared` fait plus de
 * quatre mille lignes, et un nom oublié à la main ne se verrait qu'au premier
 * import qui le cherche. `--check` n'écrit rien et sort en 1 si un baril écrit
 * ne dit plus la répartition.
 */
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SHARED = "packages/contracts/shared";
const AUDIENCES = JSON.parse(
  readFileSync(join(ROOT, "dev-toolbox/contracts-split/audiences.json"), "utf8"),
);

/** Les paquets neufs, et les sous-chemins de `@lfd/contracts` qui leur reviennent. */
export const TARGETS = {
  shop: { dir: "packages/contracts/shop", name: "@lfd/shop-contracts" },
  backoffice: { dir: "packages/contracts/backoffice", name: "@lfd/backoffice-contracts" },
};

const HEADER = `/**
 * Généré par \`dev-toolbox/contracts-split/barrels.mjs\` — ne pas éditer à la main.
 *
 * Les contrats de cette audience, RÉEXPORTÉS de \`@lfd/contracts\` tant que leur
 * source y vit (lot D3 du découpage par audience,
 * \`documentation/ci-cd/plan-decoupage-contracts.md\`).
 */
`;

/**
 * Les noms du baril de `shared`, rangés par l'audience du fichier qui les
 * DÉCLARE — résolu par le vérificateur à travers les réexports : l'index cite
 * souvent un module qui réexporte (`delivery-availability.ts` réexporte
 * `delivery-availability.values.ts`), et c'est le déclarant qui a une audience.
 *
 * @param {ts.Program} program un programme qui contient `indexPath`
 * @param {(file: string) => string | undefined} audienceOfFile chemin absolu → audience
 * @returns {Record<string, { values: string[], types: string[] }>}
 */
export function namesByAudience(program, indexPath, audienceOfFile) {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(indexPath);
  const out = {};
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || !statement.moduleSpecifier) continue;
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
      throw new Error(`export sans liste de noms : ${statement.getText()}`);
    }
    for (const element of statement.exportClause.elements) {
      let symbol = checker.getExportSpecifierLocalTargetSymbol(element);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      const files = [
        ...new Set(
          (symbol?.declarations ?? []).map((d) => realpathSync(d.getSourceFile().fileName)),
        ),
      ];
      const audiences = [...new Set(files.map(audienceOfFile))];
      if (audiences.length !== 1 || audiences[0] === undefined) {
        throw new Error(`${element.name.text} : audience introuvable (${files.join(", ")})`);
      }
      const bucket = (out[audiences[0]] ??= { values: [], types: [] });
      const name = element.name.text;
      (statement.isTypeOnly || element.isTypeOnly ? bucket.types : bucket.values).push(name);
    }
  }
  for (const bucket of Object.values(out)) {
    bucket.values.sort();
    bucket.types.sort();
  }
  return out;
}

/** Le texte d'un baril qui réexporte `names` depuis `from`. */
export function barrel(names, from) {
  const lines = [HEADER];
  if (names.values.length > 0) {
    lines.push(`export {\n${names.values.map((n) => `  ${n},`).join("\n")}\n} from "${from}";\n`);
  }
  if (names.types.length > 0) {
    lines.push(
      `export type {\n${names.types.map((n) => `  ${n},`).join("\n")}\n} from "${from}";\n`,
    );
  }
  return lines.join("\n");
}

/** Les sous-chemins de `@lfd/contracts` dont le fichier d'entrée appartient à une audience. */
function subpathsByAudience() {
  const pkg = JSON.parse(readFileSync(join(ROOT, SHARED, "package.json"), "utf8"));
  const out = {};
  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    if (subpath === ".") continue;
    const file = join(SHARED, entry.types.replace(/^\.\//u, ""));
    const audience = AUDIENCES[file];
    if (audience === "shop" || audience === "backoffice") {
      (out[audience] ??= []).push(subpath.replace(/^\.\//u, ""));
    }
  }
  return out;
}

function expectedFiles() {
  const indexPath = join(ROOT, SHARED, "src/index.ts");
  const config = ts.getParsedCommandLineOfConfigFile(
    join(ROOT, SHARED, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      },
    },
  );
  const program = ts.createProgram([indexPath], { ...config.options, noEmit: true });
  const names = namesByAudience(program, indexPath, (file) => AUDIENCES[relative(ROOT, file)]);
  const subpaths = subpathsByAudience();
  const files = {};
  for (const [audience, { dir }] of Object.entries(TARGETS)) {
    files[join(dir, "src/index.ts")] = barrel(
      names[audience] ?? { values: [], types: [] },
      "@lfd/contracts",
    );
    for (const subpath of subpaths[audience] ?? []) {
      files[join(dir, `src/${subpath}.ts`)] =
        `${HEADER}\nexport * from "@lfd/contracts/${subpath}";\n`;
    }
  }
  return { files, subpaths };
}

function main(argv) {
  const { files, subpaths } = expectedFiles();
  if (argv.includes("--subpaths")) {
    console.log(JSON.stringify(subpaths));
    return 0;
  }
  let stale = 0;
  for (const [file, text] of Object.entries(files)) {
    const path = join(ROOT, file);
    let written = null;
    try {
      written = readFileSync(path, "utf8");
    } catch {
      written = null;
    }
    if (written === text) continue;
    if (argv.includes("--check")) {
      console.error(`${file} ne dit plus la répartition : pnpm tool contracts:barrels`);
      stale += 1;
    } else {
      writeFileSync(path, text);
      console.error(`Écrit : ${file}`);
    }
  }
  return stale > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
