#!/usr/bin/env node
/**
 * Gate : **toute colonne qui porte une donnée personnelle du staff, d'un
 * réceptionnaire, d'une personne qui nous écrit (`contact` — une demande client),
 * d'un tiers (`tiers` — prestataire, partenaire, agence) ou du destinataire d'un
 * e-mail (`client`) est au registre — et
 * le registre ne cite que des colonnes qui existent.**
 *
 * ## Le trou que cette porte ferme
 *
 * `documentation/legal/rgpd-livreur.md` a été écrit le 2026-10-06 en ouvrant le
 * schéma à la main. Un inventaire en prose est juste le jour où il est écrit,
 * puis chaque migration qui ajoute un `*_by`, un `photo_key` ou une position
 * le rend faux sans un mot. Le dialogue d'information du livreur (lot suivant)
 * promettra « voici ce qui est enregistré sur vous » : une promesse tirée d'un
 * inventaire périmé est une information inexacte, ce que le RGPD reproche
 * précisément.
 *
 * Le registre machine, `documentation/legal/rgpd-registre.json`, est donc la
 * source ; la porte le confronte au schéma Prisma à chaque exécution.
 *
 * ## Ce qu'elle vérifie
 *
 * 1. Toute colonne CANDIDATE (motifs de nom ci-dessous, `@map` compris) est au
 *    registre, ou dans ses exclusions avec une raison.
 * 2. Toute entrée et toute exclusion nomme une colonne qui existe — un registre
 *    périmé échoue. Le registre peut porter des colonnes que les motifs ne
 *    voient pas (`staff_users.first_name`, `arrived_at`) : elles sont vérifiées
 *    comme existantes, pas comme candidates.
 * 3. Chaque entrée porte ses champs obligatoires, aux valeurs admises, et une
 *    `purge` qui cite un fichier présent.
 * 4. Dès que le texte d'information du livreur a une version, l'empreinte des
 *    entrées `livreur` doit être celle qu'il a vue : ajouter ou recatégoriser
 *    une donnée du livreur exige une nouvelle version du texte. Inerte tant que
 *    `texteInformation.version` est `null`.
 *
 * ## Dette affichée, jamais bloquante
 *
 * Les durées non décidées et les entrées hors du texte d'information sont
 * COMPTÉES à chaque exécution. Elles ne font pas échouer : elles sont l'état
 * réel, et le taire serait pire.
 *
 * Usage : `pnpm gate rgpd-staff` (branché dans `lint:gates`).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { FAIL, OK, flag, rootRelative } from "./lib/report.mjs";
import { PRISMA_SCHEMA_DIR, prismaSchemaFiles, prismaSchemaSource } from "./lib/prisma-schema.mjs";

const ROOT = process.cwd();
const REGISTRY_PATH = "documentation/legal/rgpd-registre.json";

/**
 * `contact` (2026-10-09) : la personne qui écrit par « Nous contacter » —
 * visiteur ou client connecté. Ni du staff ni un réceptionnaire, mais ses
 * données vivent ici pour la même raison : une colonne personnelle qu'aucun
 * inventaire ne cite n'a ni durée ni purge.
 *
 * `tiers` (Hugo, 2026-10-18) : une personne d'un prestataire, d'un partenaire
 * ou d'une agence — le contact de l'agence de la vitrine, d'abord. Catégorie
 * générique : le prochain partenaire n'en demandera pas une de plus.
 *
 * `client` (Hugo, 2026-11-06, `plan-service-e-mails.md` § 7) : le destinataire
 * d'un e-mail que nous envoyons — client d'abord, et parfois un membre du
 * staff, que la ligne ne distingue pas. Le registre ne couvre pas pour autant
 * TOUTES les données des clients : seules les tables nommées ci-dessous.
 */
export const PERSONS = ["livreur", "staff", "receptionnaire", "contact", "tiers", "client"];
const DURATION_WORDS = ["aucune-limite-decidee", "a-decider"];

/** Motifs valables dans tout schéma : un auteur, un livreur, une preuve. */
const NAME_PATTERNS = [
  /_by$/u,
  /_by_name$/u,
  /_staff_id$/u,
  /^driver_/u,
  /^receiver_name$/u,
  /^photo_key$/u,
  /^signature_key$/u,
];

/**
 * Les tables dont CHAQUE colonne est candidate (2026-10-09) : les demandes
 * clients et leurs photos (`demandes-clients.md`, §6.2) portent les
 * données d'un tiers qui écrit, et une colonne neuve y est présumée
 * personnelle — inscrite au registre, ou exclue avec sa raison.
 */
const ALL_PERSONAL_TABLES = new Set([
  "public.customer_request",
  "public.customer_request_photo",
  // Le suivi des e-mails (2026-11-06) : à qui, en quelle langue, et ce que le
  // fournisseur a répondu — une colonne neuve y est présumée personnelle.
  "mail.mail_request",
  // Le registre de préférence marketing (2026-11-08, plan
  // `la-desinscription-et-l-accord.md`, U2) : l'accord, sa preuve et le
  // retrait d'une adresse — une colonne neuve y est présumée personnelle.
  "mail.mail_marketing_preference",
  // La boîte d'envoi (2026-11-06) : sa `payload` portera les données des
  // e-mails demandés dès S2 ; une colonne neuve y est présumée personnelle.
  "platform.outbox",
  // 🔴 Les allergies d'un convive sont des données de SANTÉ, et la note d'une
  // célébration un texte libre sur une personne : une colonne neuve y est
  // présumée personnelle.
  "seating.guest_allergies",
  "seating.booking_celebration",
]);

/**
 * Une position n'est candidate que dans le schéma de la livraison : ailleurs,
 * un `*_lat` serait un point d'adresse ou de dépôt, pas un geste.
 */
const POSITION_PATTERNS = [/_lat$/u, /_lng$/u, /_accuracy_m$/u];
const POSITION_SCHEMA = "delivery";

/**
 * Une adresse e-mail n'est candidate que dans les tables d'un TIERS
 * (2026-10-18) : le contact d'un abonné de la vitrine, et sa copie dans les
 * annonces. Partout ailleurs un `*_email` est celui d'un client, que ce
 * registre ne couvre pas — l'élargir serait un autre chantier.
 */
const THIRD_PARTY_TABLE = /^public\.vitrine_/u;
const THIRD_PARTY_PATTERNS = [/(^|_)email$/u];

/**
 * Les colonnes d'ACTEUR du journal d'activité (2026-11-14,
 * `plan-suivi-commercial.md` § 3.4) : qui a fait un geste, son nom et sa
 * fonction figés — le suivi commercial les lit pour dire ce qu'a fait chaque
 * commercial. `actor_type` (customer | staff | system) n'est pas une donnée
 * personnelle, et le reste de la table (type, sujet, charge) ne désigne pas un
 * membre du staff : un motif ciblé plutôt que toute la table.
 */
const ACTOR_TABLES = new Set(["growth.activity_events"]);
const ACTOR_PATTERNS = [/^actor_(id|name|role)$/u];

/**
 * Qui vient avec un billet de Folie Event (2026-12-22) : une personne que
 * l'acheteur ou l'équipe nomme, et qui n'a rien signé elle-même.
 */
const ATTENDEE_TABLES = new Set(["folie_event.ticket"]);
const ATTENDEE_PATTERNS = [/^attendee_(name|email)$/u];

/**
 * À qui l'on propose un billet de Folie Event (2026-12-23) : un tiers que le
 * porteur nomme, et qui n'a rien demandé. Jamais accepté, il s'oublie trente
 * jours après la séance (`ForgetTransferRecipientsHandler`).
 */
const RECIPIENT_TABLES = new Set(["folie_event.ticket_transfer"]);
const RECIPIENT_PATTERNS = [/^recipient_(name|email)$/u];

/** Les colonnes du schéma, `schema.table.colonne`, telles que Postgres les nomme. */
export function columnsOf(source) {
  return columnsWithLines(source).map(({ column }) => column);
}

/** Les colonnes du schéma et la ligne (à partir de 1) qui déclare chacune. */
function columnsWithLines(source) {
  const columns = [];
  let block = null;
  source.split("\n").forEach((line, index) => {
    if (block === null) {
      const start = /^model\s+(\w+)/u.exec(line);
      if (start !== null) {
        block = { table: start[1], schema: null, fields: [] };
      }
      return;
    }
    if (line.startsWith("}")) {
      for (const { name, line: at } of block.fields) {
        columns.push({ column: `${block.schema}.${block.table}.${name}`, line: at });
      }
      block = null;
      return;
    }
    readBlockLine(line, block, index + 1);
  });
  return columns;
}

function readBlockLine(line, block, lineNumber) {
  const trimmed = line.trim();
  const table = /@@map\("([^"]+)"\)/u.exec(trimmed);
  if (table !== null) block.table = table[1];
  const schema = /@@schema\("([^"]+)"\)/u.exec(trimmed);
  if (schema !== null) block.schema = schema[1];
  if (trimmed.startsWith("@@") || trimmed.startsWith("//")) return;
  const field = /^(\w+)\s+(\w+)(\[\])?/u.exec(trimmed);
  // Un champ de relation n'est pas une colonne. Celui qui porte `@relation` est
  // écarté ; le côté inverse (`incidents DeliveryIncident[]`) passe, et c'est
  // sans effet : son nom camelCase ne porte aucun motif candidat, et une
  // entrée du registre qui le citerait serait une erreur qu'on ne voit pas.
  if (field === null || trimmed.includes("@relation")) return;
  const mapped = /@map\("([^"]+)"\)/u.exec(trimmed);
  block.fields.push({ name: mapped === null ? field[1] : mapped[1], line: lineNumber });
}

export function isCandidate(qualified) {
  const [schema, table, column] = qualified.split(".");
  if (ALL_PERSONAL_TABLES.has(`${schema}.${table}`)) return true;
  if (NAME_PATTERNS.some((pattern) => pattern.test(column))) return true;
  if (ACTOR_TABLES.has(`${schema}.${table}`)) {
    if (ACTOR_PATTERNS.some((p) => p.test(column))) return true;
  }
  if (ATTENDEE_TABLES.has(`${schema}.${table}`)) {
    if (ATTENDEE_PATTERNS.some((p) => p.test(column))) return true;
  }
  if (RECIPIENT_TABLES.has(`${schema}.${table}`)) {
    if (RECIPIENT_PATTERNS.some((p) => p.test(column))) return true;
  }
  if (THIRD_PARTY_TABLE.test(`${schema}.${table}`)) {
    if (THIRD_PARTY_PATTERNS.some((p) => p.test(column))) return true;
  }
  return schema === POSITION_SCHEMA && POSITION_PATTERNS.some((p) => p.test(column));
}

/** L'empreinte de ce que le texte d'information dit du livreur. */
export function driverFingerprint(entries) {
  const lines = entries
    .filter((entry) => entry.personne === "livreur")
    .map((entry) => `${entry.colonne}|${entry.categorie}`)
    .sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

function entryProblems(entry, root) {
  const where = `registre — ${entry.colonne ?? "(entrée sans colonne)"}`;
  const problems = [];
  for (const key of ["colonne", "categorie", "finalite"]) {
    if (typeof entry[key] !== "string" || entry[key].trim() === "") {
      problems.push(`${where} : champ \`${key}\` manquant ou vide.`);
    }
  }
  if (!PERSONS.includes(entry.personne)) {
    problems.push(`${where} : \`personne\` doit valoir ${PERSONS.join(" | ")}.`);
  }
  const c = entry.conservation;
  const isDays = typeof c === "object" && c !== null && Number.isInteger(c.jours) && c.jours > 0;
  if (!isDays && !DURATION_WORDS.includes(c)) {
    problems.push(
      `${where} : \`conservation\` doit valoir { "jours": N } ou ${DURATION_WORDS.join(" | ")}.`,
    );
  }
  if (!("purge" in entry) || (entry.purge !== null && typeof entry.purge !== "string")) {
    problems.push(`${where} : \`purge\` doit être un chemin ou null.`);
  } else if (typeof entry.purge === "string" && !existsSync(`${root}/${entry.purge}`)) {
    problems.push(`${where} : \`purge\` cite \`${entry.purge}\`, qui n'existe pas.`);
  }
  if (typeof entry.information !== "boolean") {
    problems.push(`${where} : \`information\` doit être true ou false.`);
  }
  return problems;
}

/** Tous les refus, pour un registre et un schéma donnés — pur, testable. */
export function check(registry, source, root = ROOT) {
  const existing = new Set(columnsOf(source));
  const declared = new Map(registry.entrees.map((entry) => [entry.colonne, entry]));
  const excluded = new Set(registry.exclusions.map((exclusion) => exclusion.colonne));
  const problems = [];

  for (const column of [...existing].filter(isCandidate).sort()) {
    if (!declared.has(column) && !excluded.has(column)) {
      problems.push(
        `${column} : colonne candidate absente du registre. Ajouter une entrée ` +
          `{ "colonne": "${column}", "personne", "categorie", "finalite", ` +
          `"conservation", "purge", "information": false } — ou une exclusion avec sa raison.`,
      );
    }
  }
  for (const entry of registry.entrees) {
    problems.push(...entryProblems(entry, root));
    if (typeof entry.colonne === "string" && !existing.has(entry.colonne)) {
      problems.push(`registre — ${entry.colonne} : aucune colonne de ce nom (registre périmé).`);
    }
    if (excluded.has(entry.colonne)) {
      problems.push(`registre — ${entry.colonne} : à la fois entrée et exclusion.`);
    }
  }
  for (const exclusion of registry.exclusions) {
    if (!existing.has(exclusion.colonne)) {
      problems.push(`exclusion — ${exclusion.colonne} : aucune colonne de ce nom (périmée).`);
    }
    if (typeof exclusion.raison !== "string" || exclusion.raison.trim() === "") {
      problems.push(`exclusion — ${exclusion.colonne} : une exclusion sans raison ne se lit pas.`);
    }
  }
  problems.push(...informationTextProblems(registry));
  if (declared.size !== registry.entrees.length) {
    problems.push("registre — une colonne y figure deux fois.");
  }
  return problems;
}

/**
 * 4ᵉ contrôle. Inerte tant que le texte d'information du livreur n'a pas de
 * version : il n'existe pas au 2026-10-06, le lot du dialogue d'information
 * (`documentation/legal/rgpd-livreur.md` §7, point 2) posera `version` et
 * `empreinte`.
 */
function informationTextProblems(registry) {
  const text = registry.texteInformation;
  if (text === undefined || text.version === null) {
    const informed = registry.entrees.filter((entry) => entry.information === true);
    return informed.length === 0
      ? []
      : [
          `texteInformation — ${String(informed.length)} entrée(s) en \`information: true\` ` +
            "sans texte versionné : poser `texteInformation.version` et `empreinte`.",
        ];
  }
  const actual = driverFingerprint(registry.entrees);
  if (text.empreinte === actual) return [];
  return [
    `texteInformation — les données du livreur ont changé depuis la version ` +
      `${String(text.version)} du texte (empreinte ${String(text.empreinte)} → ${actual}). ` +
      "Écrire une nouvelle version du texte d'information, puis reporter l'empreinte.",
  ];
}

function debtLines(registry) {
  const count = (predicate) => registry.entrees.filter(predicate).length;
  return [
    `  · ${String(registry.entrees.length)} entrée(s), ${String(registry.exclusions.length)} exclusion(s)`,
    `  · dette — conservation \`a-decider\` : ${String(count((e) => e.conservation === "a-decider"))}`,
    `  · dette — conservation \`aucune-limite-decidee\` : ${String(count((e) => e.conservation === "aucune-limite-decidee"))}`,
    `  · dette — hors du texte d'information (\`information: false\`) : ${String(count((e) => e.information === false))}`,
  ];
}

/** Où chaque colonne est déclarée : `Map<schema.table.colonne, { file, line }>`. */
function schemaLocations(root) {
  const locations = new Map();
  for (const file of prismaSchemaFiles(root)) {
    for (const { column, line } of columnsWithLines(readFileSync(file, "utf8"))) {
      locations.set(column, { file: rootRelative(file), line });
    }
  }
  return locations;
}

/**
 * L'endroit d'un refus : la déclaration Prisma d'une colonne candidate, sinon
 * la ligne du registre qui cite le sujet du refus, sinon le registre entier.
 */
function locate(problem, locations, registryText) {
  const subject = /^(?:registre — |exclusion — )?([\w.]+) : /u.exec(problem)?.[1];
  const declared = subject === undefined ? undefined : locations.get(subject);
  if (declared !== undefined && problem.startsWith(`${subject} : `)) {
    return { ...declared, message: problem };
  }
  const needle = subject === undefined ? '"texteInformation"' : `"${subject}"`;
  const index = registryText.indexOf(needle);
  if (index === -1) return { file: REGISTRY_PATH, message: problem };
  return {
    file: REGISTRY_PATH,
    line: registryText.slice(0, index).split("\n").length,
    message: problem,
  };
}

function main() {
  const registryText = readFileSync(`${ROOT}/${REGISTRY_PATH}`, "utf8");
  const registry = JSON.parse(registryText);
  const problems = check(registry, prismaSchemaSource(ROOT));
  if (problems.length > 0) {
    console.error(`\n${FAIL} rgpd-staff — le registre ne dit pas ce que le schéma porte\n`);
    const locations = schemaLocations(ROOT);
    // sans ligne : la ligne vient de locate(), absente quand le registre entier est en cause
    for (const problem of problems) flag(locate(problem, locations, registryText));
    console.error(
      `\n   Le registre est lu par le texte d'information du livreur : une colonne\n` +
        `   personnelle qui n'y est pas est une donnée qu'on ne lui a pas annoncée.\n` +
        `   Schéma lu : ${PRISMA_SCHEMA_DIR}.\n`,
    );
    process.exit(1);
  }
  console.log(
    `${OK} rgpd-staff : chaque donnée personnelle du staff, des réceptionnaires, des contacts, des tiers et des destinataires d'e-mails est au registre.`,
  );
  for (const line of debtLines(registry)) console.log(line);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
