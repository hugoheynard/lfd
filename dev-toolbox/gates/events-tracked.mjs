#!/usr/bin/env node
/**
 * Gate : un abonné d'événement (`@EventsHandler`) **s'inscrit au travail de fond**.
 *
 * Pourquoi un gate plutôt qu'une convention : un abonné tourne hors de la
 * requête HTTP, et personne n'attend sa fin. S'il ne s'inscrit pas auprès de
 * `BackgroundWork`, deux choses cassent en silence —
 *
 * 1. `drain()` (e2e) rend la main avant que l'abonné ait écrit : le test lit une
 *    table encore vide, ou vide la base pendant qu'une écriture arrive, et
 *    l'échec accuse le test SUIVANT. C'est le pire genre de rouge : intermittent
 *    et qui désigne le mauvais coupable.
 * 2. son échec devient un `unhandledRejection` — un log illisible, ou pire.
 *
 * Le manquement ne se voit ni au typecheck, ni au lint, ni sur un test vert :
 * il ne se voit qu'un jour de malchance, en CI, sur un test qui n'a rien à voir.
 * D'où ce filet.
 *
 * Depuis le 2026-10-04 (`documentation/journalisation/la-boite-d-envoi.md`,
 * « S'abonner »), elle couvre aussi les abonnés DURABLES (`@DurableHandler`). Eux ne
 * s'inscrivent pas eux-mêmes : c'est le relais qui les appelle, et c'est LUI
 * qui doit passer par `this.work.track(` — sans quoi `drain()` rendrait la main
 * avant leur livraison. Et un abonné durable n'ouvre pas d'unité de travail :
 * la garde commune l'ouvre, avec le reçu ; une seconde, imbriquée, rejoindrait
 * la première sans rien changer — mais dirait au lecteur le contraire.
 *
 * Usage : `pnpm gate events-tracked` (branché en CI).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SCAN_ROOTS = ["apps"];
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "client",
  "coverage",
  "out-tsc",
  ".turbo",
  ".angular",
]);

/**
 * Fichiers qui DÉFINISSENT le mécanisme, ou qui ne font que le citer.
 *
 * 🔴 Ces quatre chemins ont pointé pendant des mois vers `src/infra/events/`,
 * un dossier qui **n'existe plus** — le mécanisme a déménagé sous
 * `src/platform/`. La liste ne protégeait donc plus rien, et rien ne l'a dit :
 * la porte restait verte, parce que sa détection exige `@EventsHandler(` ET
 * `implements IEventHandler`, et que ces quatre-là ne citent le décorateur
 * qu'en prose. Une exception morte est silencieuse par construction — elle ne
 * se manifeste que le jour où l'on en aurait eu besoin.
 *
 * D'où la vérification ci-dessous : un chemin inscrit ici doit EXISTER.
 */
const ALLOWED = new Set([
  "apps/lfd-api/src/platform/events/background-work.ts",
  "apps/lfd-api/src/platform/events/events.module.ts",
  "apps/lfd-api/src/platform/events/domain-event-publisher.ts",
  "apps/lfd-api/src/platform/events/cqrs-domain-event-publisher.ts",
]);

/**
 * Une allowlist qui nomme un fichier disparu est une allowlist qui ment. On la
 * relit à chaque exécution plutôt que de la croire : c'est le seul moyen qu'un
 * déménagement de dossier se voie ici et pas trois mois plus tard.
 */
const missing = [...ALLOWED].filter((path) => !existsSync(join(ROOT, path)));
if (missing.length > 0) {
  console.error(`${FAIL} Allowlist périmée : ces chemins exemptés n'existent pas.\n`);
  for (const path of missing) {
    // sans ligne : entrée d'une liste admise devenue inutile : elle n'a pas d'endroit dans le code scanné
    flag({ file: path, message: "exemption qui ne désigne aucun fichier" });
  }
  console.error(
    "\nUne exemption qui ne désigne rien ne protège rien, et se tait. La repointer,\n" +
      "ou la retirer si le fichier a disparu pour de bon.\n",
  );
  process.exit(1);
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) {
      continue;
    }
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (entry.endsWith(".ts") && !entry.endsWith(".spec.ts")) {
      yield full;
    }
  }
}

/** Le relais qui appelle les abonnés durables : c'est lui qui s'inscrit. */
const DURABLE_RELAY = "apps/lfd-api/src/platform/outbox/outbox-relay.ts";
const DURABLE_DEFINITION = "apps/lfd-api/src/platform/outbox/durable-handler.ts";

const offenders = [];
const durableOffenders = [];
let durableHandlers = 0;
for (const root of SCAN_ROOTS) {
  for (const file of walk(join(ROOT, root))) {
    const path = relative(ROOT, file);
    if (ALLOWED.has(path)) {
      continue;
    }
    const source = readFileSync(file, "utf8");
    if (path !== DURABLE_DEFINITION && /@DurableHandler\(/u.test(source)) {
      durableHandlers += 1;
      const unitOfWork = /\bUnitOfWork\b/u.exec(source);
      if (unitOfWork !== null) {
        durableOffenders.push({
          file: path,
          line: lineAt(source, unitOfWork.index),
          message: "ouvre sa propre unité de travail",
        });
      }
      if (!source.includes("implements DurableSubscriber")) {
        durableOffenders.push({
          file: path,
          line: lineAt(source, source.indexOf("@DurableHandler(")),
          message: "n'implémente pas DurableSubscriber",
        });
      }
    }
    // Un module qui se contente d'ENREGISTRER des abonnés n'en est pas un.
    if (!source.includes("@EventsHandler(") || !source.includes("implements IEventHandler")) {
      continue;
    }
    if (!source.includes("this.work.track(")) {
      offenders.push({
        file: path,
        line: lineAt(source, source.indexOf("@EventsHandler(")),
        message: "abonné qui ne passe pas par this.work.track(...)",
      });
    }
  }
}

// Le relais doit exister et s'inscrire, qu'il ait déjà des abonnés ou non :
// le jour où le premier arrive, il est trop tard pour s'en apercevoir.
const relayPath = join(ROOT, DURABLE_RELAY);
if (!existsSync(relayPath) || !readFileSync(relayPath, "utf8").includes("this.work.track(")) {
  durableOffenders.push({
    file: DURABLE_RELAY,
    message: "le relais ne s'inscrit pas au travail de fond",
  });
}

if (durableOffenders.length > 0) {
  console.error(`${FAIL} Abonnés durables mal branchés :\n`);
  for (const offender of durableOffenders) {
    flag(offender);
  }
  console.error(
    "\nLe relais appelle les @DurableHandler sous `this.work.track(...)`, dans\n" +
      "l'unité de travail de la garde commune : l'abonné n'en ouvre pas.\n",
  );
  process.exit(1);
}

if (offenders.length > 0) {
  console.error(`${FAIL} Abonnés d'événement non suivis (BackgroundWork.track) :\n`);
  for (const offender of offenders) {
    flag(offender);
  }
  console.error(
    "\nUn abonné tourne hors de la requête : sans `this.work.track(...)`, personne\n" +
      "ne sait quand il a fini, et son échec n'a personne pour l'attraper.\n" +
      'Patron : `handle(e): void { void this.work.track(this.run(e), "<label>"); }`\n',
  );
  process.exit(1);
}

console.log(
  `${OK} Gate OK : tous les abonnés d'événement s'inscrivent au travail de fond ` +
    `(${durableHandlers} abonné(s) durable(s), relais inscrit).`,
);
