#!/usr/bin/env node
/**
 * Gate : **aucun client de base hors de `platform/database/` et de l'écoute
 * des estampilles** (plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`,
 * § 2.1 ; `plan-l-estampille-generique.md`, § 14).
 *
 * Toute connexion à la base passe par le client Prisma que
 * `platform/database/` construit : c'est lui que l'extension `$allOperations`
 * compte, que le signal d'écriture voit, que le pool borne. Un second client
 * écrirait sans que les caches sous estampille sachent qu'une écriture est
 * passée dans la requête, et prendrait des connexions hors du quota réglé.
 * Une seule exception : la connexion d'écoute (`LISTEN cache_stamps`), qui
 * ne peut pas passer par le pooler.
 *
 * ## Ce que la porte refuse
 *
 * Dans `apps/lfd-api/src`, hors tests et hors client Prisma généré, ailleurs
 * que dans `src/platform/database/` et `src/platform/cache/pg-stamp-feed.ts` :
 *
 * - un import non typé du paquet `pg` (ou `pg-pool`) ;
 * - `new Client(` / `new Pool(` (ou `new pg.Client(`…) dans un fichier qui
 *   importe `pg` ;
 * - `new PrismaClient(`, `extends PrismaClient`, `new PrismaPg(`,
 *   `new PrismaService(`.
 *
 * Usage : `pnpm gate database-clients`. Tests :
 * `node --test dev-toolbox/__tests__/database-clients.test.mjs`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag } from "./lib/report.mjs";

const SRC = "apps/lfd-api/src";

/** Les seuls endroits qui construisent un client de base. */
export const ADMITTED = [`${SRC}/platform/database/`, `${SRC}/platform/cache/pg-stamp-feed.ts`];

const SKIPPED = [
  /\/__tests__\//,
  /\.spec\.ts$/,
  /^apps\/lfd-api\/src\/platform\/database\/client\//,
];

const PG_VALUE_IMPORT = /^import\s+(?!type\b)[^;]*?from\s+["'](?:pg|pg-pool)["']/gm;
const PG_CLIENT = /\bnew\s+(?:\w+\.)?(?:Client|Pool)\s*\(/g;
const PRISMA_CLIENT =
  /\bnew\s+(?:PrismaClient|PrismaPg|PrismaService)\s*\(|\bextends\s+PrismaClient\b/g;

/** Les commentaires citent les clients pour les expliquer : on les blanchit. */
export function withoutComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
}

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

/** Les constructions de client d'une source : `{ line, what }`. */
export function clientsIn(raw) {
  const source = withoutComments(raw);
  const found = [];
  const importsPg = [...source.matchAll(PG_VALUE_IMPORT)];
  for (const match of importsPg) {
    found.push({ line: lineOf(source, match.index), what: "importe le paquet `pg`" });
  }
  if (importsPg.length > 0) {
    for (const match of source.matchAll(PG_CLIENT)) {
      found.push({
        line: lineOf(source, match.index),
        what: `construit un client pg (${match[0].trim()})`,
      });
    }
  }
  for (const match of source.matchAll(PRISMA_CLIENT)) {
    found.push({
      line: lineOf(source, match.index),
      what: `construit un client Prisma (${match[0].trim()})`,
    });
  }
  return found.sort((a, b) => a.line - b.line);
}

/** Le verdict, pur : `[{ file, line, message }]`. */
export function verdict(files) {
  const failures = [];
  for (const { path, source } of files) {
    if (
      ADMITTED.some(
        (admitted) => path === admitted || (admitted.endsWith("/") && path.startsWith(admitted)),
      )
    ) {
      continue;
    }
    if (SKIPPED.some((pattern) => pattern.test(path))) continue;
    for (const { line, what } of clientsIn(source)) {
      failures.push({
        file: path,
        line,
        message: `${what} — un client de base ne se construit que dans platform/database/ (ou l'écoute des estampilles)`,
      });
    }
  }
  return failures;
}

function typescriptFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...typescriptFiles(full));
    else if (entry.endsWith(".ts")) out.push(full);
  }
  return out;
}

function main() {
  const root = process.cwd();
  const files = typescriptFiles(join(root, SRC)).map((full) => ({
    path: relative(root, full).replace(/\\/g, "/"),
    source: readFileSync(full, "utf8"),
  }));
  const failures = verdict(files);
  if (failures.length > 0) {
    console.error(`\n${FAIL} database-clients\n`);
    for (const failure of failures) flag(failure);
    console.error(
      `\n  ${failures.length} écart(s). Passer par le client de platform/database/ ` +
        "(plan-l-ecoute-et-les-droits-du-staff.md, § 2.1).\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} database-clients : ${files.length} fichier(s) lus, aucun client de base hors de platform/database/ et de l'écoute.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
