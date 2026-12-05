#!/usr/bin/env node
/**
 * Gate : **un cache sous estampille est accordé à ses déclencheurs** — plan
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 7.
 *
 * Une réponse gardée sous l'estampille d'un sujet n'est juste que si chaque
 * table qui la rend fausse fait monter ce sujet. Le registre
 * (`apps/lfd-api/src/platform/cache/cache-subjects.ts`) le dit d'un côté, les
 * migrations (`attach_cache_stamp(…)`) de l'autre ; un désaccord sert une
 * réponse périmée sans qu'aucun test ne rougisse.
 *
 * Ce qu'elle vérifie, en lisant le texte :
 *
 * 1. chaque table d'un sujet du registre a son `attach_cache_stamp` dans les
 *    migrations, avec les mêmes colonnes — et inversement ;
 * 2. tout cache se crée par le registre (`stampedCaches.create({ … })`), avec
 *    un sujet littéral inscrit et une audience ; `new StampedCache` hors de
 *    `platform/cache/` échoue ;
 * 3. `lru-cache` ne s'importe que dans `platform/cache/` (liste admise datée) ;
 * 4. les caches faits main (`new Map` / `new LRUCache` avec une durée de vie)
 *    sont une dette comptée qui ne peut que décroître.
 *
 * Ce qu'elle ne tient pas : que les colonnes d'une attache couvrent celles
 * que la fonction `load` sélectionne, ni que `load` ne lise que les tables de
 * son sujet. La vérité en base (déclencheurs `BEFORE` présents) est éprouvée
 * par `apps/lfd-api/test/cache-stamps.e2e-spec.ts`.
 *
 * Usage : `pnpm gate cache-stamps` (branché dans `lint:gates`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.cwd();
const API_SRC = "apps/lfd-api/src";
const HOME = "apps/lfd-api/src/platform/cache/";
const REGISTRY = "apps/lfd-api/src/platform/cache/cache-subjects.ts";
const MIGRATIONS = "apps/lfd-api/prisma/migrations";
const IMPORT_ROOTS = ["apps", "packages", "gateway"];
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", ".turbo", ".angular", "client"]);

const DEBT = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "cache-stamps-debt.json"), "utf8"),
);

const unix = (path) => path.split("\\").join("/");
const columnsKey = (columns) => (columns === null ? "*" : [...columns].sort().join(","));

/** Commentaires retirés : une porte qui lit la PROSE ne garde rien. */
function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
}

/** `{ schema, table, columns }` par sujet, lus dans le texte du registre. */
export function registrySubjects(source) {
  const code = withoutComments(source);
  const start = code.indexOf("CACHE_SUBJECTS");
  const body = start < 0 ? "" : code.slice(start);
  const entries = [];
  const subjectPattern = /subject\s*:\s*"([^"]+)"/gu;
  const marks = [...body.matchAll(subjectPattern)];
  marks.forEach((mark, index) => {
    const end = index + 1 < marks.length ? marks[index + 1].index : body.length;
    const chunk = body.slice(mark.index, end);
    for (const table of chunk.matchAll(
      /\{\s*schema\s*:\s*"([^"]+)"\s*,\s*table\s*:\s*"([^"]+)"\s*(?:,\s*columns\s*:\s*\[([^\]]*)\])?/gu,
    )) {
      const columns =
        table[3] === undefined ? null : [...table[3].matchAll(/"([^"]+)"/gu)].map((c) => c[1]);
      entries.push({ subject: mark[1], schema: table[1], table: table[2], columns });
    }
  });
  return entries;
}

/** Les appels `attach_cache_stamp('s', 'schema', 'table'[, ARRAY[…]])` d'un `migration.sql`. */
export function migrationAttaches(sql) {
  const code = sql.replace(/--.*$/gmu, "");
  const found = [];
  for (const call of code.matchAll(
    /attach_cache_stamp"?\s*\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*(?:,\s*ARRAY\s*\[([^\]]*)\])?/giu,
  )) {
    const columns =
      call[4] === undefined ? null : [...call[4].matchAll(/'([^']+)'/gu)].map((c) => c[1]);
    found.push({ subject: call[1], schema: call[2], table: call[3], columns });
  }
  return found;
}

/** Les créations de cache d'un fichier : sujet littéral (ou `null`) et audience présente. */
export function cacheCreations(source) {
  const code = withoutComments(source);
  const creations = [];
  for (const call of code.matchAll(/\.create\s*(?:<[^>]*>)?\s*\(\s*\{([\s\S]*?)\}\s*\)/gu)) {
    const body = call[1];
    if (!/\bload\s*:/u.test(body) || !/\bcapacity\s*:/u.test(body)) {
      continue;
    }
    const subject = /\bsubject\s*:\s*"([^"]+)"/u.exec(body);
    creations.push({
      subject: subject === null ? null : subject[1],
      audience: /\baudience\s*:\s*"[^"]+"/u.test(body),
    });
  }
  return creations;
}

/** Vrai si ce source est un cache fait main : une mémoire et une durée de vie. */
export function handMadeCache(source) {
  return /new\s+(?:Map|LRUCache)\b/u.test(source) && /TTL|expiresAt|LIFETIME/u.test(source);
}

function selfCheck() {
  const registry = `export const CACHE_SUBJECTS = [
    { subject: "companies", tables: [{ schema: "public", table: "companies", columns: ["name", "status"] }] },
  ];`;
  const okRegistry =
    JSON.stringify(registrySubjects(registry)) ===
    JSON.stringify([
      { subject: "companies", schema: "public", table: "companies", columns: ["name", "status"] },
    ]);
  const okSql =
    migrationAttaches(
      `-- SELECT attach_cache_stamp('x','y','z');\nSELECT "public"."attach_cache_stamp"('companies', 'public', 'companies', ARRAY['name','status']);`,
    ).length === 1 &&
    migrationAttaches("CREATE FUNCTION attach_cache_stamp(p_subject text, p_schema text)")
      .length === 0;
  const creations = cacheCreations(
    `caches.create({ subject: "companies", audience: "staff", capacity: 2, load: (id) => r(id) });
     caches.create({ subject: name, capacity: 2, load: (id) => r(id) });`,
  );
  const okCreate =
    creations.length === 2 &&
    creations[0].subject === "companies" &&
    creations[0].audience &&
    creations[1].subject === null &&
    !creations[1].audience;
  const okHand =
    handMadeCache("const m = new Map(); const TTL_MS = 3;") && !handMadeCache("new Map()");
  if (!(okRegistry && okSql && okCreate && okHand)) {
    console.error("✗ cache-stamps : le détecteur se trompe sur un cas témoin.");
    process.exit(1);
  }
}

function sourceFiles(directory, test) {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    return [];
  }
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path, test);
    }
    return test(entry.name) ? [path] : [];
  });
}

const isTs = (name) => /\.(?:m?ts|tsx)$/u.test(name) && !name.endsWith(".d.ts");
const isServedTs = (name) => isTs(name) && !name.endsWith(".spec.ts");

selfCheck();

const failures = [];

// 1. Le registre et les migrations, dans les deux sens.
const declared = registrySubjects(readFileSync(join(ROOT, REGISTRY), "utf8"));
// Triées par chemin, donc par horodatage : une table rattachée par une
// migration plus récente (colonnes élargies) garde la DERNIÈRE attache. L'ordre
// de `readdirSync` n'est pas garanti d'un système de fichiers à l'autre.
const attached = sourceFiles(join(ROOT, MIGRATIONS), (name) => name === "migration.sql")
  .sort()
  .flatMap((file) => migrationAttaches(readFileSync(file, "utf8")));
const attachKey = (entry) => `${entry.subject} → ${entry.schema}.${entry.table}`;
const attachedByKey = new Map(attached.map((entry) => [attachKey(entry), entry]));
const declaredKeys = new Set(declared.map(attachKey));
for (const entry of declared) {
  const found = attachedByKey.get(attachKey(entry));
  if (found === undefined) {
    failures.push(
      `${attachKey(entry)} est au registre sans attach_cache_stamp dans une migration : ce sujet ne serait jamais invalidé par cette table.`,
    );
  } else if (columnsKey(found.columns) !== columnsKey(entry.columns)) {
    failures.push(
      `${attachKey(entry)} : colonnes du registre [${columnsKey(entry.columns)}] ≠ colonnes de l'attache [${columnsKey(found.columns)}].`,
    );
  }
}
for (const entry of attached) {
  if (!declaredKeys.has(attachKey(entry))) {
    failures.push(
      `${attachKey(entry)} est attachée dans une migration sans être au registre (${REGISTRY}).`,
    );
  }
}

// 2. Les créations de cache.
const subjects = new Set(declared.map((entry) => entry.subject));
const apiFiles = sourceFiles(join(ROOT, API_SRC), isServedTs).filter(
  (file) => !unix(file).includes("/__tests__/"),
);
for (const file of apiFiles) {
  const rel = unix(relative(ROOT, file));
  const source = readFileSync(file, "utf8");
  if (!rel.startsWith(HOME) && /new\s+StampedCache\s*[<(]/u.test(withoutComments(source))) {
    failures.push(`${rel} construit un StampedCache à la main : passer par StampedCaches.create.`);
  }
  if (rel.startsWith(HOME) || !/stamped-caches\.js"/u.test(source)) {
    continue;
  }
  for (const creation of cacheCreations(source)) {
    if (creation.subject === null || !subjects.has(creation.subject)) {
      failures.push(
        `${rel} crée un cache sous un sujet ${creation.subject === null ? "non littéral" : `« ${creation.subject} »`} absent du registre.`,
      );
    }
    if (!creation.audience) {
      failures.push(`${rel} crée un cache sans audience littérale.`);
    }
  }
}

// 3. `lru-cache` reste dans la brique.
const admittedImports = new Set(DEBT.lruCacheImports.map((entry) => entry.file));
const importers = new Set();
for (const root of IMPORT_ROOTS) {
  for (const file of sourceFiles(join(ROOT, root), isTs)) {
    const rel = unix(relative(ROOT, file));
    if (rel.startsWith(HOME) || !/from\s+["']lru-cache["']/u.test(readFileSync(file, "utf8"))) {
      continue;
    }
    importers.add(rel);
    if (!admittedImports.has(rel)) {
      failures.push(`${rel} importe lru-cache hors de platform/cache/ : passer par StampedCaches.`);
    }
  }
}
for (const rel of admittedImports) {
  if (!importers.has(rel)) {
    failures.push(`${rel} n'importe plus lru-cache : le retirer de cache-stamps-debt.json.`);
  }
}

// 4. La dette des caches faits main.
const admittedCaches = new Set(DEBT.handMadeCaches.map((entry) => entry.file));
const handMade = new Set();
for (const file of apiFiles) {
  const rel = unix(relative(ROOT, file));
  if (rel.startsWith(HOME) || !handMadeCache(readFileSync(file, "utf8"))) {
    continue;
  }
  handMade.add(rel);
  if (!admittedCaches.has(rel)) {
    failures.push(
      `${rel} garde une mémoire avec une durée de vie : déclarer un sujet et passer par StampedCaches.create.`,
    );
  }
}
for (const rel of admittedCaches) {
  if (!handMade.has(rel)) {
    failures.push(`${rel} n'est plus un cache fait main : le retirer de cache-stamps-debt.json.`);
  }
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`✗ ${failure}`);
  }
  console.error(
    "\n  Un cache sous estampille se déclare au registre (platform/cache/cache-subjects.ts),\n" +
      "  s'attache par migration (SELECT attach_cache_stamp(…)) et se crée par StampedCaches.\n",
  );
  process.exit(1);
}

console.log(
  `✓ cache-stamps : ${declared.length} table(s) sous ${subjects.size} sujet(s), accordées aux migrations ; ` +
    `${handMade.size} cache(s) fait(s) main en dette décroissante.`,
);
