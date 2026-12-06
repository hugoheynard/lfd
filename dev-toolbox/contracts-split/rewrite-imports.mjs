#!/usr/bin/env node
/**
 * Bascule les imports de contrats vers le paquet de leur audience — lot D4 de
 * `documentation/ci-cd/plan-decoupage-contracts.md`.
 *
 * Pour chaque `import` / `export … from "@lfd/contracts"` d'un fichier, les
 * noms de `shop` partent vers `@lfd/shop-contracts`, ceux de `backoffice` vers
 * `@lfd/backoffice-contracts` ; un sous-chemin d'audience
 * (`@lfd/contracts/journal-facts`) change de paquet en entier. Le reste ne
 * bouge pas. Les guillemets et le `type` de l'import d'origine sont gardés.
 *
 * Usage : `node dev-toolbox/contracts-split/rewrite-imports.mjs <dossier>…`.
 * Le compilateur et la porte `contracts-audiences` jugent le résultat.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "../..");
const PACKAGE_OF = { shop: "@lfd/shop-contracts", backoffice: "@lfd/backoffice-contracts" };

/** Nom (ou sous-chemin `./x`) → audience, lu dans les barils générés. */
export function audienceMap(root = ROOT) {
  const map = new Map();
  for (const audience of Object.keys(PACKAGE_OF)) {
    const dir = join(root, "packages/contracts", audience);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    for (const subpath of Object.keys(pkg.exports)) if (subpath !== ".") map.set(subpath, audience);
    const index = ts.createSourceFile(
      "i.ts",
      readFileSync(join(dir, "src/index.ts"), "utf8"),
      ts.ScriptTarget.ES2022,
      true,
    );
    for (const statement of index.statements) {
      if (
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause)
      ) {
        for (const element of statement.exportClause.elements) map.set(element.name.text, audience);
      }
    }
  }
  return map;
}

/** Le texte réécrit, ou le même texte s'il n'y a rien à basculer. */
export function rewrite(text, names) {
  const source = ts.createSourceFile("x.ts", text, ts.ScriptTarget.ES2022, true);
  const edits = [];
  for (const statement of source.statements) {
    const isImport = ts.isImportDeclaration(statement);
    const isExport = ts.isExportDeclaration(statement);
    if (!(isImport || isExport) || !statement.moduleSpecifier) continue;
    const specifier = statement.moduleSpecifier.text;
    const quote = statement.moduleSpecifier.getText()[0];
    if (specifier.startsWith("@lfd/contracts/")) {
      const sub = specifier.slice("@lfd/contracts/".length);
      const audience = names.get(`./${sub}`);
      if (audience) {
        edits.push({
          start: statement.moduleSpecifier.getStart(),
          end: statement.moduleSpecifier.getEnd(),
          text: `${quote}${PACKAGE_OF[audience]}/${sub}${quote}`,
        });
      }
      continue;
    }
    if (specifier !== "@lfd/contracts") continue;
    const clause = isImport ? statement.importClause?.namedBindings : statement.exportClause;
    if (!clause || !(ts.isNamedImports(clause) || ts.isNamedExports(clause))) continue;
    if (isImport && statement.importClause.name) continue; // un import par défaut : rien de tel ici
    const groups = { shared: [], shop: [], backoffice: [] };
    for (const element of clause.elements) {
      const audience = names.get((element.propertyName ?? element.name).text) ?? "shared";
      groups[audience].push(element.getText());
    }
    if (groups.shop.length === 0 && groups.backoffice.length === 0) continue;
    const keyword = isImport ? "import" : "export";
    const typeOnly = (isImport ? statement.importClause.isTypeOnly : statement.isTypeOnly)
      ? " type"
      : "";
    const semi = statement.getText().trimEnd().endsWith(";") ? ";" : "";
    const line = (list, from) =>
      `${keyword}${typeOnly} { ${list.join(", ")} } from ${quote}${from}${quote}${semi}`;
    const parts = [];
    if (groups.shared.length > 0) parts.push(line(groups.shared, "@lfd/contracts"));
    for (const audience of ["shop", "backoffice"]) {
      if (groups[audience].length > 0) parts.push(line(groups[audience], PACKAGE_OF[audience]));
    }
    edits.push({ start: statement.getStart(), end: statement.getEnd(), text: parts.join("\n") });
  }
  let out = text;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

/**
 * `--skip <fichier>` : une liste de chemins à ne pas toucher (un par ligne) —
 * ceux qu'une autre session a en cours dans le même dépôt.
 */
function main(args) {
  const skipAt = args.indexOf("--skip");
  const skip = new Set(
    skipAt >= 0
      ? readFileSync(args[skipAt + 1], "utf8")
          .split("\n")
          .filter(Boolean)
      : [],
  );
  const dirs = skipAt >= 0 ? args.filter((_, i) => i !== skipAt && i !== skipAt + 1) : args;
  const names = audienceMap();
  let changed = 0;
  for (const dir of dirs) {
    const files = execFileSync("git", ["ls-files", "--", dir], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\n")
      .filter((f) => /\.tsx?$/u.test(f));
    for (const file of files) {
      if (skip.has(file)) continue;
      const path = join(ROOT, file);
      const text = readFileSync(path, "utf8");
      const next = rewrite(text, names);
      if (next !== text) {
        writeFileSync(path, next);
        changed += 1;
      }
    }
  }
  console.error(`Fichiers réécrits : ${changed}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2));
}
