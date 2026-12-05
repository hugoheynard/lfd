#!/usr/bin/env node
/**
 * Gate : **une migration ajoute une ressource, jamais un droit à un rôle.**
 *
 * Plan `documentation/livraisons/droits/plan-droits-par-geste.md`, DG-D2 et 5.5. Seize
 * migrations ont écrit dans `staff_role_definitions` entre le 2026-09-01 et le
 * 2026-10-01 : chaque ressource neuve arrivait avec « son attribution à des
 * rôles », si bien que qui avait quel droit se décidait dans le code, contre
 * l'écran `/admin/staff-roles` censé le régler. La règle, écrite dans le
 * `CLAUDE.md`, serait restée de la prose contre seize précédents.
 *
 * ## Ce qu'elle refuse
 *
 * Toute mention de `staff_role_definitions` ou de `staff_permission_overrides`
 * dans le SQL (commentaires `--` ôtés) d'un `migration.sql` POSTÉRIEUR à la
 * bascule des droits par geste.
 *
 * ## Ce qu'elle laisse
 *
 * - les migrations d'avant la bascule — elles sont l'histoire, et un
 *   `migration.sql` appliqué ne se touche pas ;
 * - **la pose d'une estampille de cache** (`attach_cache_stamp('staff', 'public',
 *   'staff_role_definitions', …)`) : elle place des déclencheurs sur la table
 *   pour que le cache des droits se relise quand ils changent — elle n'écrit
 *   aucun droit ;
 * - **la bascule elle-même** (`20261001130200_la_bascule_des_droits_par_geste`),
 *   seule exception, datée : une ressource qui reprend des routes existantes ne
 *   devait faire perdre l'accès à personne le jour du déploiement.
 *
 * Si la bascule disparaît du dossier, la porte échoue : sans son repère, elle
 * ne saurait plus où commence l'interdit, et se tairait.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const MIGRATIONS = join(ROOT, "apps/lfd-api/prisma/migrations");

/** La seule migration admise à écrire des droits — et le repère de l'interdit. */
const SWITCHOVER = "20261001130200_la_bascule_des_droits_par_geste";

/** Les tables où vivent les droits d'un rôle et les écarts d'une personne. */
const GRANT_TABLES = /\b(staff_role_definitions|staff_permission_overrides)\b/g;

/** Un appel `attach_cache_stamp(…)` : des déclencheurs de cache, pas un droit. */
const CACHE_STAMP_ATTACH = /"?public"?\."?attach_cache_stamp"?\s*\([^;]*\)/giu;

/**
 * Le SQL sans ses commentaires de ligne ni ses poses d'estampille : expliquer
 * la règle n'est pas l'enfreindre, et suivre une table n'est pas l'écrire.
 */
function withoutComments(sql) {
  return sql
    .split("\n")
    .map((line) => line.replace(/--.*$/u, ""))
    .join("\n")
    .replace(CACHE_STAMP_ATTACH, "");
}

/** Comme `withoutComments`, mais en blanchissant : les positions et les lignes restent. */
function maskedComments(sql) {
  const blank = (text) => text.replace(/[^\n]/gu, " ");
  return sql.replace(/--.*$/gmu, blank).replace(CACHE_STAMP_ATTACH, blank);
}

if (!existsSync(join(MIGRATIONS, SWITCHOVER, "migration.sql"))) {
  console.error(
    `\n${FAIL} no-role-grants-in-migrations\n\n  Repère introuvable : ${SWITCHOVER}.\n` +
      "  La porte compte à partir de la bascule des droits par geste ; sans elle, elle ne\n" +
      "  sait plus où commence l'interdit. Rétablir le dossier, ou mettre à jour le repère.\n",
  );
  process.exit(1);
}

const later = readdirSync(MIGRATIONS)
  .filter((entry) => statSync(join(MIGRATIONS, entry)).isDirectory())
  .filter((entry) => entry > SWITCHOVER)
  .sort();

const failures = [];
for (const migration of later) {
  const file = join(MIGRATIONS, migration, "migration.sql");
  if (!existsSync(file)) {
    continue;
  }
  const sql = readFileSync(file, "utf8");
  const hits = withoutComments(sql).match(GRANT_TABLES) ?? [];
  if (hits.length > 0) {
    const masked = maskedComments(sql);
    const first = masked.search(GRANT_TABLES);
    failures.push({
      file,
      line: first < 0 ? undefined : lineAt(masked, first),
      message: `écrit des droits : ${[...new Set(hits)].join(", ")}`,
    });
  }
}

if (failures.length > 0) {
  console.error(`\n${FAIL} no-role-grants-in-migrations\n`);
  for (const failure of failures) {
    flag(failure);
  }
  console.error(
    '\n  Une migration ajoute une ressource (`ALTER TYPE "StaffResource" ADD VALUE`), jamais\n' +
      "  un droit à un rôle : qui a quel droit se règle à l'écran (/admin/staff-roles). Une\n" +
      "  ressource neuve s'accorde à l'admin à l'écran tant que l'admin n'est pas calculé\n" +
      "  (documentation/livraisons/droits/plan-droits-par-geste.md, DG-D2 et 5.4).\n",
  );
  process.exit(1);
}

console.log(
  `${OK} no-role-grants-in-migrations : ${String(later.length)} migration(s) après la bascule,\n` +
    `  aucune n'écrit de droit ; ${SWITCHOVER} reste la seule exception.`,
);
