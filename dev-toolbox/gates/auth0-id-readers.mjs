#!/usr/bin/env node
/**
 * Gate : **l'identifiant de connexion stocké en base ne se lit que là où il sert
 * à l'identité — et ne s'écrit jamais dans un message.**
 *
 * `lint:subject-readers` tient le `sub` qui arrive dans le JETON. Celui-ci tient
 * le même identifiant une fois RANGÉ : `staff_users.auth0_id`, `users.auth0_sub`
 * et la table des `sub` de chaque fiche (`staff_subject_aliases`). Relu depuis
 * la base, il peut fuir sans jamais toucher un principal — servi dans une vue,
 * recopié comme auteur, ou écrit dans un log (
 * `documentation/journalisation/architecture-journalisation.md` §12, §8).
 *
 * Deux règles :
 *
 * 1. **Liste admise des lecteurs.** Hors de `platform/auth/` et
 *    `platform/identity/`, seul un fichier inscrit dans `ADMITTED`, avec sa
 *    raison, peut nommer ces colonnes. Un lecteur de plus échoue ; un lecteur
 *    admis qui ne lit plus échoue aussi, pour que la liste se vide au lieu de
 *    mentir.
 * 2. **Jamais dans un message**, même chez un lecteur admis : une interpolation
 *    `${…auth0Id…}` dans un gabarit de chaîne (log, erreur, message) échoue
 *    partout, `platform/` compris. C'est ce qui s'est produit le 2026-09-18 —
 *    « Adresse désynchronisée pour auth0|… » dans le log de production de
 *    `update-staff-user.handler.ts`, dans un fichier qui avait toutes les
 *    raisons de lire la colonne.
 *
 * ## Ce qu'elle voit, et ce qu'elle ne voit pas
 *
 * Une lecture du TEXTE, commentaires retirés : les noms Prisma (`auth0Id`,
 * `auth0Sub`, `staffSubjectAlias`) et SQL (`auth0_id`, `auth0_sub`,
 * `staff_subject_aliases`). Une valeur déjà sortie de la colonne et renommée
 * (`const who = row.auth0Id` puis `${who}`) échappe à la règle 2 — mais le
 * fichier qui fait la première lecture est, lui, dans la liste admise : c'est
 * là qu'on la relit.
 *
 * Les tests ne sont pas lus : un doublé écrit un `sub`, c'est son travail. Le
 * client Prisma généré non plus.
 *
 * Usage : `pnpm gate auth0-id-readers` (branché dans `lint:gates`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SCAN_ROOT = "apps/lfd-api/src";
const SKIP_DIRS = new Set(["node_modules", "dist", "client", "coverage", ".turbo", "__tests__"]);

/** Les dossiers dont c'est le métier : l'authentification et l'identité. */
const IDENTITY_HOMES = ["apps/lfd-api/src/platform/auth/", "apps/lfd-api/src/platform/identity/"];

const STAFF_DIR = "apps/lfd-api/src/staff/";
const ACCOUNT_DIR = "apps/lfd-api/src/lafoliecoffee/account/";

/**
 * Les lecteurs admis hors de ces dossiers, **et pourquoi**. Vérifiés le
 * 2026-09-18 en cherchant chaque nom de colonne dans le code (commentaires
 * retirés) de `apps/lfd-api/src`.
 */
const ADMITTED = new Map([
  [
    "apps/lfd-api/src/platform/cache/cache-subjects.ts",
    "nomme la colonne `auth0_id` dans le registre des sujets de cache : un changement de cette colonne fait monter l'estampille du sujet `staff` ; le fichier ne lit aucune valeur (2026-12-05)",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/customer-principal.resolver.ts`,
    "rapproche le `sub` prouvé du `User` local — c'est la résolution du principal client",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/unknown-subject-admission.ts`,
    "nomme le moyen du compte qui porte déjà l'adresse, et rattache le `sub` à un invité " +
      "jamais entré (2026-10-09) ; seul le fournisseur sort, jamais le `sub`",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/guest-account-claim.ts`,
    "pose le `sub` d'une première entrée sur l'unique fiche invité de l'adresse, sous la " +
      "condition `auth0_sub IS NULL` (R1 du plan bienvenue, 2026-10-11) ; le `sub` ne sort pas",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-company-member.repository.ts`,
    "rend le `sub` d'un membre pour lui émettre un lien ou propager son adresse chez le fournisseur",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-pending-access.reader.ts`,
    "le `sub` d'un accès en attente, pour lui fabriquer un lien de mot de passe",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-login-subject.reader.ts`,
    "dit si un sujet de connexion ouvre DÉJÀ un autre compte — le seul garde-fou " +
      "contre un compte rendu inatteignable par un rattachement (2026-09-22) ; " +
      "seul notre identifiant en sort, le sujet n'est ni rendu ni journalisé",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-impersonation-subjects.ts`,
    "l'impersonation de développement, inerte en production",
  ],
  [
    "apps/lfd-api/src/lafoliecoffee/orders/infrastructure/prisma-guest-buyer.registrar.ts",
    "`auth0_sub IS NULL` est ce qui FAIT l'invité sans compte",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-counter-particular-file.repository.ts`,
    "`auth0_sub IS NOT NULL` dit si la fiche particulier est connectable (une adresse " +
      "ne s'ajoute qu'à une fiche sans connexion) ; un compte, jamais la valeur",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/counter-buyer-guest-file.ts`,
    "`auth0_sub IS NULL` est ce qui FAIT l'acheteur sans accès d'un compte du comptoir",
  ],
  [
    "apps/lfd-api/src/lafoliecoffee/orders/infrastructure/prisma-guest-order-notice.reader.ts",
    "distingue l'invité (sans `sub`) de la personne qui a un compte",
  ],
  [
    "apps/lfd-api/src/lafoliecoffee/orders/infrastructure/prisma-completed-order.reader.ts",
    "dit si l'acheteur d'une commande définitive est un invité — seul un invité ne " +
      "gagne pas de points (plan des points de fidélité, D1, 2026-09-26) ; " +
      "un booléen en sort, le `sub` jamais",
  ],
  [
    "apps/lfd-api/src/lafoliecoffee/orders/cancellation/infrastructure/prisma-customer-cancellation-subject.reader.ts",
    "dit si l'acheteur peut se connecter : le lien d'annulation d'un invité ne vaut que sans " +
      "compte (plan d'annulation, C6.4, S3, 2026-10-13) ; un booléen en sort, le `sub` jamais",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-particular-login.reader.ts`,
    "dit si une fiche saisie par l'équipe a un compte connectable : sans compte, le public " +
      "des promotions suit le réglage des fiches du comptoir (`auth0_sub IS NOT NULL` en SQL, " +
      "2026-12-19) ; un booléen en sort, le `sub` jamais",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-particular.finder.ts`,
    "dit, sur la carte de recherche du comptoir, si le particulier a un compte connectable " +
      "(`auth0_sub IS NOT NULL` en SQL, 2026-11-20) ; un booléen en sort, le `sub` jamais",
  ],
  [
    `${ACCOUNT_DIR}infrastructure/prisma-particular-records.reader.ts`,
    "dit, sur la carte d'un brouillon de particulier, si la personne a un compte connectable, " +
      "comme la recherche du comptoir (`auth0_sub IS NOT NULL` en SQL, 2026-12-30) ; un booléen " +
      "en sort, le `sub` jamais",
  ],
  ["apps/lfd-api/src/dev/seeding/client.seed.ts", "le semis de développement crée des comptes"],
  [
    "apps/lfd-api/src/dev/seeding/neighbour-clients.seed.ts",
    "le semis de développement crée les comptes des clients voisins, même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/sub-account-people.seed.ts",
    "le semis de développement crée les gouvernantes et détenteurs des sous-comptes (sub fictifs `seed|…`), même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/sub-account-chalets.seed.ts",
    "le semis de développement déclare les personnes des chalets de démonstration (sub fictifs `seed|…`), même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/sub-account-hotels.seed.ts",
    "le semis de développement déclare les personnes du groupe hôtelier de démonstration (sub fictifs `seed|…`), même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/delivery-clients.seed.ts",
    "le semis de développement déclare les comptes des clients de la journée de livraison (sub fictifs `seed|…`), même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/tomorrow-rounds-clients.seed.ts",
    "le semis de développement déclare les comptes des maisons des tournées de demain (sub fictifs `seed|…`), même raison",
  ],
  [
    "apps/lfd-api/src/dev/seeding/seeded-founders.seed.ts",
    "le semis de développement reconnaît SES personnes au préfixe `seed|` de leur sub fictif, pour accepter leur rattachement de fondateur (2026-11-01)",
  ],
  [
    `${STAFF_DIR}directory/domain/staff-user-state.ts`,
    "l'état d'une fiche porte son `sub` pour la seule propagation d'adresse",
  ],
  [
    `${STAFF_DIR}directory/domain/staff-user.repository.ts`,
    "le port de l'annuaire expose le `sub` au même titre",
  ],
  [
    `${STAFF_DIR}directory/infrastructure/prisma-staff-user.repository.ts`,
    "l'annuaire lie une fiche à son identité (`markInvited`) et garde ses `sub` successifs",
  ],
  [`${STAFF_DIR}directory/infrastructure/staff-user.rows.ts`, "la ligne lue par l'annuaire"],
  [
    `${STAFF_DIR}directory/infrastructure/staff-mutation-target.ts`,
    "l'état d'avant d'une édition, sorti du dépôt de l'annuaire le 2026-09-26 : " +
      "`auth0Id` y sert à propager une adresse changée chez le fournisseur",
  ],
  [
    `${STAFF_DIR}directory/application/update-staff-user.handler.ts`,
    "propage une adresse changée chez le fournisseur, qui ne connaît que le `sub`",
  ],
  [
    `${STAFF_DIR}directory/infrastructure/prisma-staff-author-directory.ts`,
    "rassemble les `sub` sous lesquels une fiche a écrit — la lecture tolérante du plan, D4",
  ],
  [
    `${STAFF_DIR}directory/infrastructure/staff-author-index.ts`,
    "nomme un acte écrit sous un `sub` (ancien ou actuel) — la lecture tolérante du plan, D4",
  ],
  [
    `${STAFF_DIR}invitations/open-staff-access.service.ts`,
    "l'invitation relie ou réutilise l'identité de la fiche",
  ],
  [
    `${STAFF_DIR}invitations/prisma-pending-staff-access.reader.ts`,
    "le `sub` d'une invitation en cours, pour relancer son lien",
  ],
  [
    `${STAFF_DIR}permissions/prisma-staff-access.resolver.ts`,
    "la résolution d'accès : du `sub` du jeton à la fiche",
  ],
]);

const COLUMN =
  /\b(?:auth0Id|auth0Sub|auth0_id|auth0_sub|staffSubjectAlias|staff_subject_aliases)\b/u;
/** Une interpolation de gabarit qui nomme une de ces colonnes. */
const IN_MESSAGE = /\$\{[^}]*\b(?:auth0Id|auth0Sub|auth0_id|auth0_sub)\b[^}]*\}/u;

/** Commentaires retirés : une porte qui lit la PROSE ne garde rien. */
function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
}

/** Comme `withoutComments`, mais en blanchissant : les positions et les lignes restent. */
function maskedComments(source) {
  const blank = (text) => text.replace(/[^\n]/gu, " ");
  return source.replace(/\/\*[\s\S]*?\*\//gu, blank).replace(/^\s*\/\/.*$/gmu, blank);
}

/** La ligne du premier motif dans le code — l'endroit seul : la valeur ne sort jamais. */
function lineOf(source, pattern) {
  const code = maskedComments(source);
  const match = pattern.exec(code);
  return match === null ? undefined : lineAt(code, match.index);
}

const readsColumn = (source) => COLUMN.test(withoutComments(source));
const writesInMessage = (source) => IN_MESSAGE.test(withoutComments(source));

/**
 * Le détecteur, éprouvé à chaque exécution. Une porte dont le motif s'est cassé
 * ne refuse plus rien, et le dit en vert.
 */
function selfCheck() {
  const reads = [
    ["x({ where: { auth0Id: s } });", true],
    ["select: { auth0Sub: true }", true],
    ["sql`SELECT auth0_id FROM staff_users`;", true],
    ["prisma.staffSubjectAlias.findMany();", true],
    ["// auth0Id dans un commentaire", false],
    ["/** auth0Sub */ x(user.id);", false],
  ];
  const messages = [
    ["logger.error(`Adresse pour ${before.auth0Id}`);", true],
    ["throw new E(`sub ${row.auth0Sub} inconnu`);", true],
    ["logger.error(`Adresse pour la fiche ${before.id}`);", false],
    ["// `${before.auth0Id}`", false],
  ];
  const broken = [
    ...reads.filter(([source, expected]) => readsColumn(source) !== expected),
    ...messages.filter(([source, expected]) => writesInMessage(source) !== expected),
  ];
  if (broken.length > 0) {
    console.error(
      `${FAIL} auth0-id-readers : le détecteur se trompe sur ${broken.length} cas témoin(s).`,
    );
    process.exit(1);
  }
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path);
    }
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}

const unix = (path) => path.split("\\").join("/");
const inIdentityHome = (rel) => IDENTITY_HOMES.some((home) => rel.startsWith(home));

selfCheck();

const root = join(ROOT, SCAN_ROOT);
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`${FAIL} auth0-id-readers : ${SCAN_ROOT} introuvable.`);
  process.exit(1);
}

const newReaders = [];
const inMessages = [];
const readers = new Set();
for (const file of sourceFiles(root)) {
  const rel = unix(relative(ROOT, file));
  if (rel.includes("/platform/database/client/")) {
    continue;
  }
  const source = readFileSync(file, "utf8");
  if (writesInMessage(source)) {
    inMessages.push({ rel, line: lineOf(source, IN_MESSAGE) });
  }
  if (inIdentityHome(rel) || !readsColumn(source)) {
    continue;
  }
  readers.add(rel);
  if (!ADMITTED.has(rel)) {
    newReaders.push({ rel, line: lineOf(source, COLUMN) });
  }
}
const stale = [...ADMITTED.keys()].filter((rel) => !readers.has(rel));

if (inMessages.length + newReaders.length + stale.length > 0) {
  console.error(`\n${FAIL} auth0-id-readers\n`);
  for (const { rel, line } of inMessages) {
    flag({
      file: rel,
      line,
      message:
        "écrit un identifiant de connexion dans un message (log, erreur) : " +
        "désignez la fiche ou le compte par SON id.",
    });
  }
  for (const { rel, line } of newReaders) {
    flag({ file: rel, line, message: "lit un identifiant de connexion hors de la liste admise." });
  }
  for (const rel of stale) {
    // sans ligne : entrée d'une liste admise devenue inutile : elle n'a pas d'endroit dans le code scanné
    flag({ file: rel, message: "est admis mais ne lit plus la colonne : retirez-le de ADMITTED." });
  }
  console.error(
    "\n  Un auteur, un sujet de log, un identifiant servi à un écran est un id de chez nous.\n" +
      "  Si la lecture sert vraiment l'IDENTITÉ (le fournisseur de connexion ne connaît que\n" +
      "  le `sub`), ajoutez le fichier à ADMITTED avec sa raison écrite.\n",
  );
  process.exit(1);
}

console.log(
  `${OK} auth0-id-readers : ${readers.size} lecteur(s) admis de l'identifiant de connexion ` +
    "hors de l'authentification ; aucun ne l'écrit dans un message.",
);
