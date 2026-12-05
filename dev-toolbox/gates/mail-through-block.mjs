#!/usr/bin/env node
/**
 * Gate : **un e-mail se demande au bloc `mail`** (plan
 * `documentation/mail/plan-service-e-mails.md`, lot S1).
 *
 * Aujourd'hui chaque bloc qui envoie un e-mail injecte le mailer lui-même
 * (`MAILER`) : il choisit le gabarit, envoie, lit le résultat. Le bloc `mail`
 * déclare désormais sa porte, `Mail` (`mail/channels/requests/`) —
 * `mail.send` dans la transaction, `mail.sendAndAwaitReceipt` pour le résultat à l'écran. Le lot
 * S2 fera passer les envoyeurs par elle, bloc par bloc.
 *
 * ## Ce que la porte refuse
 *
 * Un fichier de `apps/lfd-api/src` qui injecte le mailer :
 * `@Inject(MAILER)`, ou `MAILER` dans la liste `inject: [...]` d'une fabrique.
 * Le transport, `MAIL_TRANSPORT`, compte de la même façon : l'injecter serait
 * contourner la porte ET le journal.
 *
 * ## Deux listes
 *
 * - **ADMITTED** : le bloc `mail` (c'est son travail — il fabrique aussi le
 *   mailer depuis le lot S3b).
 * - **DEBT** : les envoyeurs pas encore passés par la porte, relevés le
 *   2026-11-06 (31, le compte du plan, § 1). Un fichier hors des deux listes
 *   qui injecte le mailer échoue ; un fichier de la dette devenu propre échoue
 *   aussi, pour qu'on le raye. La liste ne grandit pas, elle se vide.
 *
 * Portée : `apps/lfd-api/src/**.ts`, hors `__tests__/` et `*.spec.ts`. Les
 * commentaires sont blanchis : ils citent le mailer pour l'expliquer.
 *
 * Usage : `pnpm gate mail-through-block`. Tests :
 * `node --test dev-toolbox/__tests__/mail-through-block.test.mjs`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag } from "./lib/report.mjs";

const SRC = "apps/lfd-api/src";

/** Ceux dont le travail EST l'envoi. Une entrée finissant par `/` couvre un dossier. */
export const ADMITTED = {
  // Le module du mailer (`platform/mailer/mailer.module.ts`) y figurait : il
  // fabriquait MAILER. Il ne le fait plus depuis le lot S3b — le bloc `mail`
  // compose le mailer avec ses gabarits (`mail/templates/mail-transport.providers.ts`).
  [`${SRC}/mail/`]: "le bloc des e-mails : il compose le mailer et sa porte envoie par lui",
};

/**
 * Les envoyeurs qui injectent encore le mailer (relevés le 2026-11-06, lot S1).
 * En retirer un = l'avoir fait passer par la porte `Mail` (lot S2). S2a a rayé
 * les 11 de `lafoliecoffee/orders` (2026-11-06), S2b les 5 de `lafoliecoffee/account`, S2c les
 * 3 de `lafoliecoffee/contact`, S2d les 2 de `lafoliecoffee/accounting`, S2e le mandat de
 * `lafoliecoffee/payments`, S2f le dossier de `production`, S2g les 2 de `staff`, S2h
 * les 6 isolés — la sonde de déploiement comprise, entrée dans le bloc
 * (2026-11-06). Liste VIDE : tout envoyeur neuf hors du bloc échoue.
 */
export const DEBT = [];

/** Les commentaires citent le mailer pour l'expliquer : on les blanchit. */
export function withoutComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
}

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

const TOKENS = "(?:MAILER|MAIL_TRANSPORT)";
const RULES = [
  new RegExp(`@Inject\\(\\s*(${TOKENS})\\s*\\)`, "g"),
  new RegExp(`\\binject\\s*:\\s*\\[[^\\]]*?\\b(${TOKENS})\\b`, "g"),
];

/** Les injections d'une source : `[ligne, jeton]`. */
export function injectionsIn(raw) {
  const source = withoutComments(raw);
  const found = [];
  for (const pattern of RULES) {
    for (const match of source.matchAll(pattern)) {
      found.push([lineOf(source, match.index), match[1]]);
    }
  }
  return found.sort((a, b) => a[0] - b[0]);
}

function isAdmitted(path, admitted) {
  return Object.keys(admitted).some((entry) =>
    entry.endsWith("/") ? path.startsWith(entry) : path === entry,
  );
}

/** Le verdict, pur : ce qui échoue, et la dette restante. */
export function verdict(files, debt, admitted = {}) {
  const failures = [];
  const remaining = [];
  const indebted = new Set();
  for (const { path, source } of files) {
    const found = injectionsIn(source);
    if (found.length === 0 || isAdmitted(path, admitted)) continue;
    indebted.add(path);
    if (debt.includes(path)) {
      remaining.push(path);
      continue;
    }
    for (const [line, token] of found) {
      failures.push({
        file: path,
        line,
        message:
          `injecte ${token} — envoyer l'e-mail par la porte \`Mail\` (\`mail.send\`) ` +
          "(mail/channels/requests/) ; la dette ne fait que décroître",
      });
    }
  }
  for (const path of debt) {
    if (!indebted.has(path)) {
      // sans ligne : entrée de dette devenue inutile, elle n'a pas d'endroit dans le code lu
      failures.push({
        file: path,
        message: "inscrit en dette mais propre (ou disparu) — le retirer de DEBT",
      });
    }
  }
  return { failures, remaining };
}

function typescriptFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__" || entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...typescriptFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".spec.ts")) {
      out.push(full);
    }
  }
  return out;
}

function main() {
  const root = process.cwd();
  const files = typescriptFiles(join(root, SRC)).map((full) => ({
    path: relative(root, full).replace(/\\/g, "/"),
    source: readFileSync(full, "utf8"),
  }));
  const { failures, remaining } = verdict(files, DEBT, ADMITTED);
  for (const entry of Object.keys(ADMITTED)) {
    try {
      statSync(join(root, entry));
    } catch {
      // sans ligne : chemin admis absent du disque, il n'a pas de ligne
      failures.push({
        file: entry,
        message: "admis mais introuvable — déplacé ? corriger ADMITTED",
      });
    }
  }
  if (failures.length > 0) {
    console.error(`\n${FAIL} mail-through-block\n`);
    for (const failure of failures) flag(failure);
    console.error(
      `\n  ${failures.length} écart(s). Un e-mail se demande au bloc \`mail\` ` +
        "(plan-service-e-mails.md, S1–S2).\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} mail-through-block : ${files.length} fichier(s) lus, aucun envoyeur neuf hors du bloc.\n` +
      `  Dette : ${remaining.length} fichier(s) injectent encore le mailer — compté, pas ignoré.`,
  );
  for (const path of remaining) console.log(`    ${path}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
