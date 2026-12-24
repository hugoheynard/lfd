#!/usr/bin/env node
/**
 * Gate : **un modèle a UN propriétaire, et lui seul le lit.**
 *
 * ## Le trou que cette porte ferme
 *
 * `lint:context-boundaries` lit le **graphe d'imports**. `lint:cross-schema-join`
 * lit le **SQL écrit à la main**. Aucune des deux ne voit une classe qui
 * interroge en Prisma direct les tables d'un bloc qui n'est pas le sien —
 * `PrismaService` est une brique technique, donc l'importer ne trahit rien, et
 * `prisma.user.findUnique()` n'est pas du SQL.
 *
 * `CLAUDE.md` le dit deux fois, en toutes lettres : « une frontière qu'on ne
 * franchit qu'en SQL est franchie quand même », et « c'est arrivé deux fois ».
 * Cette porte est la troisième, celle qui manquait.
 *
 * ## Comment la propriété est établie — dérivée, jamais écrite à la main
 *
 * **Le propriétaire d'un modèle est le bloc qui l'ÉCRIT.** Une table peut être
 * lue de plusieurs endroits sans dommage ; elle ne peut avoir qu'un auteur, et
 * cet auteur est celui qui en porte les invariants.
 *
 * C'est ce qui rend cette porte tenable : rien à maintenir. Un modèle ajouté au
 * schéma est classé le jour où quelqu'un l'écrit, sans qu'aucune liste ne bouge.
 * `lint:cross-schema-join` a fait le chemin inverse — il recopiait la liste des
 * schémas, elle est devenue fausse, et il la LIT désormais dans le `datasource`.
 *
 * Un modèle qu'aucun bloc n'écrit — une table alimentée par migration, ou lue
 * seule — n'a pas de propriétaire : la porte se tait plutôt que d'en inventer un.
 *
 * ## Ce que cette porte NE tient pas
 *
 * Elle ne rend pas la frontière **impossible** : une seule base, une seule URL,
 * un seul client Prisma. Une jointure `b2b → pim` marcherait toujours. Elle la
 * rend **visible**, ce qui est le cran au-dessus de la relecture et le cran en
 * dessous de l'interdiction — cf. la hiérarchie des garde-fous.
 *
 * Usage : `pnpm gate prisma-model-ownership` (branché dans `lint:gates`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { prismaSchemaSource } from "./lib/prisma-schema.mjs";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";
import {
  crossingForeignKeys,
  declaredForeignKeys,
  judgeForeignKeys,
  touchesDeclared,
} from "./lib/prisma-ownership-rules.mjs";

const ROOT = process.cwd();
const SCAN_ROOT = "apps/lfd-api/src";
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "coverage",
  ".turbo",
  // Le client Prisma GÉNÉRÉ. Ses JSDoc sont pleins d'exemples
  // `prisma.user.findMany()` qui ne sont l'accès de personne.
  "client",
  // Les tests montent ce qu'ils éprouvent : un e2e qui sème une commande écrit
  // dans les tables de tous les blocs, et c'est son travail.
  "__tests__",
]);

/**
 * **Les blocs**, tels que `src/` les dessine. La matrice de `CLAUDE.md` porte
 * sur eux, et cette porte aussi : deux contextes d'un même bloc qui partagent
 * une table sont un sujet de découpe interne, pas de frontière.
 */
const BLOCKS = new Set([
  "staff",
  "pim",
  "lafoliecoffee",
  "production",
  "handover",
  "platform",
  // ▸ LA MÉDIATHÈQUE, sortie du référentiel le 2026-09-23. Sans cette ligne, la
  //   porte IGNORAIT `src/media/` — ni écrivain, ni lecteur — et le
  //   déménagement l'aurait DÉSARMÉE au lieu de l'invoquer. C'est `vitruve` qui
  //   l'a relevé sur le plan, avant qu'une ligne soit écrite.
  "media",
  // ▸ LES ALLERGÈNES (2026-12-22). Leurs tables sont encore dans le schéma `pim` ;
  //   le propriétaire se lit par le bloc qui ÉCRIT.
  "allergens",
  // ▸ LA LIVRAISON (2026-09-29). Ses tables sont dans le schéma `production`,
  //   mais le propriétaire se lit par le bloc qui ÉCRIT : sans cette ligne,
  //   `src/delivery/` serait ignoré, et n'importe quel bloc pourrait écrire
  //   la flotte sans que rien ne rougisse — le piège déjà raconté pour `media`.
  "delivery",
  // ▸ LE COLISAGE (2026-10-04, `colisage.md`, K1). Armée AVANT que
  //   le bloc existe : sans cette ligne, `src/packing/` serait ignoré, et le
  //   fournil pourrait écrire l'ombre du colisage sans que rien ne rougisse.
  "packing",
  // ▸ LES E-MAILS (2026-11-06, `plan-service-e-mails.md`, S0). Armée AVANT que
  //   le bloc existe, pour la même raison : sans cette ligne, `src/mail/`
  //   serait ignoré, et un autre bloc pourrait lire ses demandes et son suivi.
  "mail",
  // ▸ L'ENCAISSEMENT (`payment/`, plan M2 §4.1, puis le bloc agnostique du
  //   2026-11-22). Sans cette ligne, `src/payment/` serait ignoré, et le
  //   commerce pourrait lire ou écrire l'état de l'argent sans que rien ne
  //   rougisse.
  "payment",
  // ▸ LE PANIER (2026-11-20, `le-panier.md`). Sans cette ligne,
  //   `src/shop-cart/` serait ignoré et le catalogue pourrait relire
  //   `shop_carts` en direct sans que rien ne rougisse.
  "shop-cart",
  // ▸ LES PANIERS RÉCURRENTS (`commandes/paniers-recurrents/les-paniers-recurrents.md`). Sans cette
  //   ligne, `src/recurring/` serait ignoré, et la fiche client ou le
  //   catalogue pourraient relire `recurring.basket` sans que rien ne rougisse.
  "recurring",
  // ▸ LES ÉVÉNEMENTS (`les-evenements.md`). Sans cette ligne, `src/events/`
  //   serait ignoré, et le fournil pourrait relire `events.function_sheet` en
  //   direct au lieu du port qu'il déclare.
  "events",
  // ▸ LA SOCIÉTÉ QUI VEND ET ENCAISSE (`plan-legal-entities.md`, § 2.1 et
  //   § 9 bis e). Armée AVANT que le bloc reçoive son premier fichier : le
  //   modèle `LegalEntity` lui est DÉCLARÉ (`prisma-model-ownership-debt.json`),
  //   et ses lecteurs d'aujourd'hui y sont comptés en dette décroissante.
  "legal-entities",
  // ▸ LA FACTURE (`le-bloc-invoicing.md`, § 7). Armée AVANT que le bloc
  //   reçoive son premier fichier : sans cette ligne, `src/invoicing/` serait
  //   ignoré, et les tables qu'il recevra seraient lisibles de partout.
  "invoicing",
  // ▸ LA FOLIE SHOP (`folie-shop/le-catalogue.md`, § 8.1). Armée AVANT que
  //   le bloc reçoive son premier modèle : sans cette ligne, `src/folie-shop/`
  //   serait ignoré, et le commerce du café pourrait lire le schéma
  //   `folie_shop` sans que rien ne rougisse.
  "folie-shop",
  // ▸ FOLIE EVENT (`folie-event/plan-e1.md`, § 9). Même raison : sans cette
  //   ligne, le schéma `folie_event` serait lisible de partout, en silence.
  "folie-event",
  // ▸ LE PLAN DE TABLE (`folie-event/plan-de-table.md`, § 10).
  "seating",
  // ▸ LES TEXTES LÉGAUX (`legal/les-textes-legaux.md`).
  "legal-texts",
]);

/**
 * **Ce qui n'est pas un bloc**, et pourquoi chacun est hors sujet.
 *
 * - `dev/` — le semis. Il écrit dans toutes les tables par définition ; le
 *   compter en ferait le propriétaire de tout le dépôt.
 * - `appBootstrap/` — la racine de composition, seule autorisée à connaître
 *   tout le monde.
 * - `ops/` — les sondes d'exploitation, qui lisent pour surveiller et n'ont
 *   d'invariant sur rien.
 */
const NOT_A_BLOCK = new Set(["dev", "appBootstrap", "ops"]);

const WRITE =
  /\bprisma\s*\.\s*([a-z][A-Za-z0-9]*)\s*\.\s*(?:create|createMany|update|updateMany|upsert|delete|deleteMany|createManyAndReturn)\b/gu;
const READ = /\bprisma\s*\.\s*([a-z][A-Za-z0-9]*)\s*\.\s*(?:find\w*|count|aggregate|groupBy)\b/gu;

/**
 * **Une écriture en SQL brut** (`INSERT INTO "schema"."table"`, `UPDATE …`).
 * Une table qu'on n'écrit qu'ainsi — un `ON CONFLICT` que Prisma ne sait pas
 * exprimer, comme le panier — aurait sinon un propriétaire introuvable, et la
 * porte se tairait sur ses lecteurs. La table est rendue à son modèle par le
 * `@@map` du schéma.
 */
const RAW_WRITE = /\b(?:INSERT\s+INTO|UPDATE)\s+"([a-z_]+)"\s*\.\s*"([a-z_0-9]+)"/gu;

/**
 * **Un délégué passé en valeur** (`helper(this.prisma.shopCart, …)`) : la
 * méthode est appelée plus loin, sur un paramètre, et `READ` ne la voit pas.
 * Passer le délégué d'un modèle, c'est le lire.
 */
const DELEGATE = /\bprisma\s*\.\s*([a-z][A-Za-z0-9]*)\b(?!\s*\.)/gu;

/** `schéma.table` → nom du modèle, lu dans les `@@map` / `@@schema` de Prisma. */
function modelsByTable() {
  const byTable = new Map();
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.name.endsWith(".prisma")) {
        continue;
      }
      for (const match of readFileSync(path, "utf8").matchAll(
        /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gmu,
      )) {
        const name = match[1];
        const body = match[2];
        const table = /@@map\("([^"]+)"\)/u.exec(body)?.[1] ?? name;
        const schema = /@@schema\("([^"]+)"\)/u.exec(body)?.[1] ?? "public";
        byTable.set(`${schema}.${table}`, name.charAt(0).toLowerCase() + name.slice(1));
      }
    }
  };
  walk(join(ROOT, "apps/lfd-api/prisma/schema"));
  return byTable;
}

/**
 * **Les accès hors bloc encore tolérés**, chacun avec sa raison et sa date.
 *
 * La liste ne peut que **décroître** : un accès qui n'y figure pas échoue, et
 * une entrée qui a cessé d'exister échoue aussi. C'est le même contrat que
 * `lint:code-language` et `lint:no-type-escapes`.
 */
const DEROGATIONS = [
  // Vide depuis le 2026-09-18. La dernière entrée (`staffUser` lu par `b2b`,
  // posée le 2026-09-09) attendait « un port de lecture d'annuaire » côté
  // staff : c'est `StaffAuthorDirectory` (`staff/directory/`), et les deux
  // lecteurs du commerce passent désormais par lui.
];

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path);
    }
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

/** Ne garde d'un passage retiré que ses sauts de ligne : les numéros de ligne restent vrais. */
function blanked(passage) {
  return passage.replace(/[^\n]/gu, "");
}

/** Commentaires et imports retirés : ni l'un ni l'autre n'accède à une table. */
function withoutNoise(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//gu, blanked)
    .replace(/^\s*\/\/.*$/gmu, blanked)
    .replace(/^import[\s\S]*?;$/gmu, blanked);
}

const root = join(ROOT, SCAN_ROOT);
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`${FAIL} prisma-model-ownership : ${SCAN_ROOT} introuvable.`);
  process.exit(1);
}

const TABLES = modelsByTable();

/**
 * **Les propriétaires DÉCLARÉS**, et les fichiers qui les lisent encore.
 *
 * La propriété se dérive de l'écrivain, sauf pendant un déménagement : le
 * modèle est promis à un bloc qui ne l'écrit pas encore, et c'est l'ancien
 * écrivain qui devient lecteur hors bloc. Pour ces modèles-là, la dette se
 * compte par FICHIER (`files`), pas par bloc : un fichier nettoyé qui reste
 * inscrit échoue, un fichier neuf qui touche le modèle échoue.
 *
 * Un fichier touche le modèle s'il appelle son délégué (`prisma.<modèle>`),
 * s'il nomme sa table en SQL — qualifiée, ou derrière `FROM`, `JOIN`,
 * `UPDATE`, `INSERT INTO`, `DELETE FROM` —, ou s'il parle à Prisma et suit la
 * relation (`<relation>: {`). La chaîne `"<table>"` seule ne suffit pas : elle
 * est aussi une valeur (`"invoice"` est un type de sujet de paiement).
 */
const DEBT = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "prisma-model-ownership-debt.json"),
    "utf8",
  ),
);
const DECLARED_OWNERS = DEBT.declaredOwners ?? {};

/** modèle déclaré → fichiers hors de son bloc qui le touchent. */
const declaredReaders = new Map(Object.keys(DECLARED_OWNERS).map((model) => [model, new Set()]));

/** modèle → bloc → { writes, reads, exemples de fichiers } */
const usage = new Map();
for (const file of sourceFiles(root)) {
  const rel = relative(ROOT, file).split("\\").join("/");
  const inSrc = rel.slice(`${SCAN_ROOT}/`.length);
  const top = inSrc.split("/")[0];
  if (NOT_A_BLOCK.has(top) || !BLOCKS.has(top)) {
    continue;
  }
  const source = withoutNoise(readFileSync(file, "utf8"));
  const note = (model, kind, index) => {
    if (!usage.has(model)) {
      usage.set(model, new Map());
    }
    const blocks = usage.get(model);
    const seen = blocks.get(top) ?? { writes: 0, reads: 0, files: new Set(), lines: new Map() };
    seen[kind] += 1;
    seen.files.add(rel);
    const line = lineAt(source, index);
    seen.lines.set(rel, Math.min(seen.lines.get(rel) ?? line, line));
    blocks.set(top, seen);
  };
  for (const match of source.matchAll(WRITE)) {
    note(match[1], "writes", match.index);
  }
  for (const match of source.matchAll(READ)) {
    note(match[1], "reads", match.index);
  }
  for (const match of source.matchAll(RAW_WRITE)) {
    const model = TABLES.get(`${match[1]}.${match[2]}`);
    if (model !== undefined) {
      note(model, "writes", match.index);
    }
  }
  for (const match of source.matchAll(DELEGATE)) {
    note(match[1], "reads", match.index);
  }
  for (const [model, declaration] of Object.entries(DECLARED_OWNERS)) {
    if (top !== declaration.block && touchesDeclared(source, model, declaration)) {
      declaredReaders.get(model).add(rel);
    }
  }
}

const declared = new Set(DEROGATIONS.map((entry) => `${entry.model}@${entry.block}`));
const used = new Set();
const disowned = [];
const trespassing = [];

for (const [model, blocks] of [...usage].sort(([a], [b]) => a.localeCompare(b))) {
  if (model in DECLARED_OWNERS) {
    // Tenu par fichier, plus bas.
    continue;
  }
  const writers = [...blocks].filter(([, seen]) => seen.writes > 0).map(([block]) => block);
  if (writers.length > 1) {
    disowned.push({ model, writers, blocks });
    continue;
  }
  const owner = writers[0];
  if (owner === undefined) {
    // Personne ne l'écrit : aucune propriété à faire respecter.
    continue;
  }
  for (const [block, seen] of blocks) {
    if (block === owner) {
      continue;
    }
    const key = `${model}@${block}`;
    if (declared.has(key)) {
      used.add(key);
      continue;
    }
    trespassing.push({ model, owner, block, files: [...seen.files], lines: seen.lines });
  }
}

const stale = [...declared].filter((key) => !used.has(key));

/**
 * **Les clés étrangères déclarées qui traversent un propriétaire**
 * (`le-bloc-invoicing.md`, § 6). Le propriétaire d'une table est son seul
 * écrivain, ou le bloc qui lui est déclaré. Une clé qui va d'un bloc à un
 * autre couple leurs tables en base sans qu'aucun import ni aucune requête le
 * montre : chacune est inscrite dans `foreignKeys` de
 * `prisma-model-ownership-debt.json`, avec sa date et sa raison. Une clé neuve
 * échoue ; une entrée qui ne traverse plus échoue aussi.
 */
const ownerOf = new Map();
for (const [model, blocks] of usage) {
  const writers = [...blocks].filter(([, seen]) => seen.writes > 0).map(([block]) => block);
  if (writers.length === 1) {
    ownerOf.set(model, writers[0]);
  }
}
for (const [model, declaration] of Object.entries(DECLARED_OWNERS)) {
  ownerOf.set(model, declaration.block);
}
const ADMITTED_KEYS = DEBT.foreignKeys ?? [];
const undated = ADMITTED_KEYS.filter(
  (entry) => !/^\d{4}-\d{2}-\d{2}$/u.test(entry.since ?? "") || !entry.reason,
);
const crossingKeys = crossingForeignKeys(declaredForeignKeys(prismaSchemaSource(ROOT)), ownerOf);
const foreignKeys = judgeForeignKeys(crossingKeys, ADMITTED_KEYS);

/** fichiers neufs / fichiers nettoyés encore inscrits, par modèle déclaré. */
const declaredNew = [];
const declaredStale = [];
for (const [model, readers] of declaredReaders) {
  const inscribed = new Set(DEBT.files?.[model] ?? []);
  for (const file of readers) {
    if (!inscribed.has(file)) {
      declaredNew.push({ model, file });
    }
  }
  for (const file of inscribed) {
    if (!readers.has(file)) {
      declaredStale.push({ model, file });
    }
  }
}

if (
  disowned.length > 0 ||
  trespassing.length > 0 ||
  stale.length > 0 ||
  declaredNew.length > 0 ||
  declaredStale.length > 0 ||
  foreignKeys.unadmitted.length > 0 ||
  foreignKeys.stale.length > 0 ||
  undated.length > 0
) {
  console.error(`\n${FAIL} prisma-model-ownership\n`);
  for (const { model, file } of declaredNew) {
    // sans ligne : le lecteur est relevé par fichier, pas par accès
    flag({
      file,
      message: `${model} appartient à « ${DECLARED_OWNERS[model].block} » — lu hors du bloc par un fichier neuf`,
    });
  }
  for (const { model, file } of declaredStale) {
    // sans ligne : entrée d'une liste admise devenue inutile : elle n'a pas d'endroit dans le code scanné
    flag({
      file,
      message: `${model} — ne le lit plus : le retirer de prisma-model-ownership-debt.json`,
    });
  }
  for (const { model, writers } of disowned) {
    console.error(
      `  ${model} — ÉCRIT par ${writers.join(" ET ")} : deux auteurs, aucun propriétaire`,
    );
  }
  for (const { model, owner, block, files, lines } of trespassing) {
    for (const file of files) {
      flag({
        file,
        line: lines.get(file),
        message: `${model} appartient à « ${owner} » — lu par « ${block} »`,
      });
    }
  }
  for (const key of stale) {
    console.error(`  ${key} — dérogation déclarée qui n'existe plus : la retirer`);
  }
  for (const { key, fromBlock, toBlock } of foreignKeys.unadmitted) {
    console.error(
      `  clé étrangère ${key} — de « ${fromBlock} » vers « ${toBlock} » : une frontière franchie en base. ` +
        "La retirer (identifiant opaque), ou l'inscrire dans `foreignKeys` avec sa date et sa raison.",
    );
  }
  for (const key of foreignKeys.stale) {
    console.error(`  clé étrangère ${key} — ne traverse plus : la retirer de \`foreignKeys\``);
  }
  for (const entry of undated) {
    console.error(`  clé étrangère ${entry.key} — entrée sans date (\`since\`) ou sans raison`);
  }
  console.error(
    "\n  Un bloc qui lit la table d'un autre a franchi une frontière que ni le\n" +
      "  graphe d'imports ni la porte des schémas ne voient. Le remède est un\n" +
      "  PORT : le bloc qui a besoin déclare, celui qui possède fournit,\n" +
      "  `appBootstrap` relie. Cf. `ImpersonationSubjects`, posé le 2026-09-09\n" +
      "  pour exactement ce motif.\n",
  );
  process.exit(1);
}

console.log(
  `${OK} prisma-model-ownership : ${String(usage.size)} modèle(s), chacun lu par son seul propriétaire.`,
);
for (const [model, readers] of declaredReaders) {
  console.log(
    `  ${model} → « ${DECLARED_OWNERS[model].block} » : ${String(readers.size)} lecteur(s) hors bloc en dette — en baisse seulement.`,
  );
}
console.log(
  `  Clés étrangères qui traversent un propriétaire : ${String(crossingKeys.length)}, toutes inscrites et datées.`,
);
if (DEROGATIONS.length > 0) {
  console.log(`  Dérogations déclarées : ${String(DEROGATIONS.length)} — en baisse seulement.`);
}
