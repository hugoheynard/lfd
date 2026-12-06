#!/usr/bin/env node
/**
 * À quelle audience appartient chaque fichier de `@lfd/contracts` ?
 *
 * Lot D0 de `documentation/ci-cd/plan-decoupage-contracts.md`. Le paquet sera
 * coupé en trois — `shared` (les deux fronts), `shop` (la boutique seule),
 * `backoffice` (l'équipe seule) — et les fichiers que seule l'API lit
 * reviendront dans `apps/lfd-api` (`api`).
 *
 * La mesure se fait AU COMPILATEUR : chaque nom importé de `@lfd/contracts`
 * (baril ou sous-chemin) est résolu par le vérificateur de types jusqu'au
 * fichier qui le déclare, à travers les `export *` et les alias. Une mesure par
 * expressions régulières laissait dix fichiers « à l'API seule » sans pouvoir
 * dire si un front les atteignait par un chemin indirect.
 *
 * Puis la fermeture : un fichier importé par un fichier d'audience X est lu par
 * X. Sans elle, `shared/` importerait `shop/`, ce que le découpage interdit.
 * Les POINTS D'ENTRÉE (le baril, `shop-values`…) sont lus par qui les importe,
 * mais ne propagent rien : le baril réexporte tout, et le propager rendrait
 * tout partagé alors que chaque front n'y prend que ses noms.
 *
 * Sortie : `dev-toolbox/contracts-split/audiences.json`, que D5 et la porte
 * `contracts-audiences` liront. `--check` n'écrit rien et sort en 1 si le
 * fichier écrit ne dit plus la mesure.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { classify } from "./classify.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CONTRACTS_SRC = realpathSync(join(ROOT, "packages/contracts/shared/src"));
const OUTPUT = join(ROOT, "dev-toolbox/contracts-split/audiences.json");
/** Les contrats qu'aucun front n'importe, rangés par l'audience de leur route. */
const ROUTE_AUDIENCES = join(ROOT, "dev-toolbox/contracts-split/route-audiences.json");

/**
 * Les lecteurs, et l'audience qu'ils portent. `b2b-ui` et `catalog-ui` sont
 * embarqués par les DEUX fronts : ce qu'ils lisent est lu par les deux.
 */
const READERS = [
  { dir: "apps/lfc-ecommerce-frontend", tsconfig: "tsconfig.app.json", audiences: ["shop"] },
  { dir: "packages/storefront-layout", tsconfig: "tsconfig.json", audiences: ["shop"] },
  { dir: "apps/lfd-backoffice-frontend", tsconfig: "tsconfig.app.json", audiences: ["backoffice"] },
  { dir: "packages/b2b-ui", tsconfig: "tsconfig.json", audiences: ["shop", "backoffice"] },
  { dir: "packages/catalog-ui", tsconfig: "tsconfig.json", audiences: ["shop", "backoffice"] },
];

/**
 * Les paquets d'où un lecteur prend un contrat : `@lfd/contracts` et les deux
 * paquets d'audience, qui réexportent ses fichiers — le vérificateur suit le
 * réexport jusqu'au fichier qui déclare.
 */
const CONTRACT_PACKAGES = ["@lfd/contracts", "@lfd/shop-contracts", "@lfd/backoffice-contracts"];

const isContractsFile = (fileName) => fileName.startsWith(CONTRACTS_SRC + "/");
const toRepo = (fileName) => relative(ROOT, fileName);

function trackedTs(dir) {
  return execFileSync("git", ["ls-files", "--", `${dir}/src`], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.tsx?$/u.test(f) && !f.endsWith(".d.ts"))
    .map((f) => join(ROOT, f));
}

function compilerOptions(dir, tsconfig) {
  const path = join(ROOT, dir, tsconfig);
  const parsed = ts.getParsedCommandLineOfConfigFile(
    path,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      },
    },
  );
  return { ...parsed.options, noEmit: true };
}

/** Les fichiers de contracts qui déclarent ce qu'importe un lecteur. */
function declaredFilesReadBy(reader) {
  const program = ts.createProgram(
    trackedTs(reader.dir),
    compilerOptions(reader.dir, reader.tsconfig),
  );
  const checker = program.getTypeChecker();
  const found = new Set();
  const entries = new Set();
  const unresolved = [];

  const record = (identifier, label) => {
    let symbol = checker.getSymbolAtLocation(identifier);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const files = (symbol?.declarations ?? [])
      .map((d) => realpathSync(d.getSourceFile().fileName))
      .filter(isContractsFile);
    if (files.length === 0) unresolved.push(label);
    files.forEach((f) => found.add(f));
  };

  for (const source of program.getSourceFiles()) {
    if (!source.fileName.startsWith(join(ROOT, reader.dir))) continue;
    const visit = (node) => {
      const spec =
        node.moduleSpecifier ?? (ts.isImportTypeNode(node) ? node.argument?.literal : undefined);
      const fromContracts =
        spec &&
        ts.isStringLiteral(spec) &&
        CONTRACT_PACKAGES.some((pkg) => spec.text === pkg || spec.text.startsWith(`${pkg}/`));
      // Le point d'entrée lui-même (le baril, `shop-values`…) est lu : un
      // sous-chemin qui ne fait que réexporter doit suivre ceux qui l'importent,
      // même si le vérificateur saute par-dessus pour aller au fichier qui déclare.
      const entry =
        fromContracts && !ts.isImportTypeNode(node) ? checker.getSymbolAtLocation(spec) : undefined;
      entry?.declarations
        ?.map((d) => realpathSync(d.getSourceFile().fileName))
        .filter(isContractsFile)
        .forEach((f) => entries.add(f));
      // Un sous-chemin d'un paquet d'audience (`@lfd/shop-contracts/shop-values`)
      // réexporte le point d'entrée de même nom de `@lfd/contracts` : c'est lui
      // qui est lu.
      if (fromContracts && !ts.isImportTypeNode(node)) {
        const shared = spec.text.replace(
          /^@lfd\/(shop|backoffice)-contracts\//u,
          "@lfd/contracts/",
        );
        if (shared !== spec.text) {
          const resolved = ts.resolveModuleName(
            shared,
            source.fileName,
            program.getCompilerOptions(),
            ts.sys,
          ).resolvedModule?.resolvedFileName;
          if (resolved && isContractsFile(realpathSync(resolved)))
            entries.add(realpathSync(resolved));
        }
      }
      if (fromContracts && ts.isImportDeclaration(node)) {
        const bindings = node.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          bindings.elements.forEach((e) =>
            record(e.name, `${toRepo(source.fileName)} ${e.name.text}`),
          );
        } else if (bindings) {
          // `import * as x` : on ne sait pas quels noms suivent — tout le module.
          unresolved.push(`${toRepo(source.fileName)} import * de ${spec.text}`);
        }
      } else if (
        fromContracts &&
        ts.isExportDeclaration(node) &&
        node.exportClause &&
        ts.isNamedExports(node.exportClause)
      ) {
        node.exportClause.elements.forEach((e) =>
          record(e.propertyName ?? e.name, `${toRepo(source.fileName)} ${e.name.text}`),
        );
      } else if (fromContracts && ts.isImportTypeNode(node) && node.qualifier) {
        const last = ts.isIdentifier(node.qualifier) ? node.qualifier : node.qualifier.right;
        record(last, `${toRepo(source.fileName)} import("${spec.text}").${last.text}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { files: found, entries, unresolved };
}

/** Les imports relatifs de chaque fichier de contracts, résolus par le compilateur. */
function contractsGraph() {
  const roots = trackedTs("packages/contracts/shared").filter((f) => !f.includes("/__tests__/"));
  const program = ts.createProgram(
    roots,
    compilerOptions("packages/contracts/shared", "tsconfig.json"),
  );
  const graph = {};
  for (const source of program.getSourceFiles()) {
    const from = realpathSync(source.fileName);
    if (!isContractsFile(from)) continue;
    const deps = new Set();
    for (const statement of source.statements) {
      const spec = statement.moduleSpecifier;
      if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith(".")) continue;
      const resolved = ts.resolveModuleName(
        spec.text,
        source.fileName,
        program.getCompilerOptions(),
        ts.sys,
      );
      const target = resolved.resolvedModule?.resolvedFileName;
      if (target) deps.add(toRepo(realpathSync(target)));
    }
    graph[toRepo(from)] = [...deps];
  }
  return graph;
}

function measure() {
  const graph = contractsGraph();
  const readers = {};
  const entryReaders = {};
  const unresolved = [];
  const add = (into, file, audiences) => {
    const key = toRepo(file);
    into[key] = [...new Set([...(into[key] ?? []), ...audiences])];
  };
  for (const reader of READERS) {
    const { files, entries, unresolved: missed } = declaredFilesReadBy(reader);
    unresolved.push(...missed);
    files.forEach((f) => add(readers, f, reader.audiences));
    entries.forEach((f) => add(entryReaders, f, reader.audiences));
  }
  const routes = JSON.parse(readFileSync(ROUTE_AUDIENCES, "utf8"));
  for (const [file, { audiences }] of Object.entries(routes)) {
    if (file.startsWith("$")) continue;
    if (!graph[file]) unresolved.push(`route-audiences.json nomme un fichier absent : ${file}`);
    add(readers, join(ROOT, file), audiences);
  }
  return { audiences: classify(graph, readers, entryReaders), unresolved };
}

const { audiences, unresolved } = measure();
const counts = Object.values(audiences).reduce(
  (acc, a) => ({ ...acc, [a]: (acc[a] ?? 0) + 1 }),
  {},
);
console.error(`Fichiers : ${Object.keys(audiences).length} — ${JSON.stringify(counts)}`);
if (unresolved.length > 0) {
  console.error(`Imports non résolus (${unresolved.length}) :\n  ${unresolved.join("\n  ")}`);
}
const json = JSON.stringify(audiences, null, 2) + "\n";
if (process.argv.includes("--check")) {
  const written = readFileSync(OUTPUT, "utf8");
  if (written !== json) {
    console.error("audiences.json ne dit plus la mesure : pnpm tool contracts:audiences");
    process.exit(1);
  }
} else {
  writeFileSync(OUTPUT, json);
  console.error(`Écrit : ${toRepo(OUTPUT)}`);
}
process.exit(unresolved.length > 0 ? 1 : 0);
