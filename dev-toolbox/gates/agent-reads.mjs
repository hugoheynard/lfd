#!/usr/bin/env node
/**
 * Gate : **un `GET` n'écrit pas, et l'annuaire de l'agent dit ce que rend chaque
 * lecture.**
 *
 * `platform/agent-reads` offre à l'agent toutes les lectures `GET` de l'équipe,
 * décrites par les contrôleurs. Un `GET` se rejoue, se précharge et s'essaie :
 * s'il écrit, il inscrit des gestes que personne n'a faits (`CLAUDE.md`, § 4).
 *
 * Elle refuse :
 *
 * - dans un contrôleur, un `@Get` qui exécute une commande, en direct ou par une
 *   autre méthode de la classe — sauf les anciennes adresses d'`OLD_ADDRESSES`,
 *   comptées, qui ne peuvent que décroître ;
 * - un `@QueryHandler` qui reçoit de quoi écrire (`CommandBus`,
 *   `ActivityRecorder`) ;
 * - une lecture de l'annuaire sans `@AgentRead("…")`, ou dont la phrase est trop
 *   courte, n'est pas un texte littéral, ou sert déjà à une autre route : l'agent
 *   choisit sa route sur cette phrase, et deux pareilles ne la lui disent pas.
 *
 * Ce qu'elle ne voit PAS : un handler de lecture qui écrirait par un dépôt ou un
 * service intermédiaire. Le CQRS (`CLAUDE.md`, § 4) l'interdit déjà.
 *
 * Usage : `pnpm gate agent-reads`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SRC = join(ROOT, "apps", "lfd-api", "src");
const SKIP_DIRS = new Set(["__tests__", "client"]);

/**
 * Les `GET` devenus des `POST` le 2026-12-16, gardés pour les pages ouvertes avant
 * ce déploiement. À vider au déploiement suivant ; rien n'y entre.
 */
const HTTP = "apps/lfd-api/src/lafoliecoffee";
const OLD_ADDRESSES = new Set([
  `${HTTP}/accounting/http/admin-account-bank-exports.controller.ts#fileByGet`,
  `${HTTP}/accounting/http/admin-collection-batches.controller.ts#fileByGet`,
  `${HTTP}/accounting/http/admin-collection-tests.controller.ts#bankAccountByGet`,
  `${HTTP}/accounting/http/admin-mandate-bank-exports.controller.ts#fileByGet`,
  `${HTTP}/delivery-notes/http/admin-counter-delivery-notes.controller.ts#carrierPdfByGet`,
  `${HTTP}/delivery-notes/http/admin-order-delivery-notes.controller.ts#carrierPdfByGet`,
  `${HTTP}/delivery-notes/http/admin-order-delivery-notes.controller.ts#clientPdfByGet`,
]);

/** Les décorateurs qui ouvrent une route à l'équipe (`admin-surface.decorator.ts`). */
const STAFF = new Set([
  "AdminSurface",
  "AdminSelfSurface",
  "RequirePermission",
  "RequireAnyPermission",
]);
/** En dessous, la phrase ne dit pas ce qui distingue la route. */
const MIN_DESCRIPTION = 15;

const COMMAND = /\bcommands?(?:Bus)?\s*\.execute\b/u;
const WRITER = /private readonly \w+: (?:CommandBus|ActivityRecorder)\b/u;

const decoratorsOf = (node) =>
  (ts.getDecorators(node) ?? [])
    .map(({ expression }) => expression)
    .filter(ts.isCallExpression)
    .map(({ expression }) => expression.getText());

/** Les `@Get` d'une source qui exécutent une commande, même par une autre méthode de la classe. */
export function writingReadsIn(source) {
  const tree = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  return tree.statements.filter(ts.isClassDeclaration).flatMap((declaration) => {
    const methods = declaration.members.filter(ts.isMethodDeclaration).map((method) => ({
      method,
      name: method.name.getText(),
      body: method.body?.getText() ?? "",
    }));
    const writers = new Set(methods.filter(({ body }) => COMMAND.test(body)).map((m) => m.name));
    let before;
    do {
      before = writers.size;
      for (const { name, body } of methods) {
        if ([...writers].some((writer) => body.includes(`this.${writer}(`))) writers.add(name);
      }
    } while (writers.size !== before);
    return methods
      .filter(({ method, name }) => writers.has(name) && decoratorsOf(method).includes("Get"))
      .map(({ method, name }) => ({ line: lineAt(source, method.getStart(tree)), name }));
  });
}

const callsOf = (node) =>
  (ts.getDecorators(node) ?? []).map(({ expression }) => expression).filter(ts.isCallExpression);

const servesFile = (method, calls) =>
  calls.some(
    (call) =>
      call.expression.getText() === "Header" && /content-type/iu.test(call.arguments[0].getText()),
  ) ||
  method.parameters.some((parameter) =>
    callsOf(parameter).some((call) => call.expression.getText() === "Res"),
  );

/**
 * Les lectures de l'annuaire d'une source, avec leur phrase ; `null` si elle
 * manque ou n'est pas un texte littéral. Mêmes exclusions que
 * `describe-agent-reads.ts` : hors de l'équipe, et les fichiers.
 */
export function describedReadsIn(source) {
  const tree = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const reads = [];
  for (const declaration of tree.statements.filter(ts.isClassDeclaration)) {
    const surface = decoratorsOf(declaration);
    for (const method of declaration.members.filter(ts.isMethodDeclaration)) {
      const calls = callsOf(method);
      const names = calls.map((call) => call.expression.getText());
      const staff = [...surface, ...names].some((name) => STAFF.has(name));
      if (!staff || !names.includes("Get")) continue;
      if (servesFile(method, calls)) continue;
      const text = calls.find((call) => call.expression.getText() === "AgentRead")?.arguments[0];
      reads.push({
        line: lineAt(source, method.getStart(tree)),
        name: method.name.getText(),
        description: text !== undefined && ts.isStringLiteralLike(text) ? text.text.trim() : null,
      });
    }
  }
  return reads;
}

/** Ce qui ne va pas dans les phrases de toutes les lectures, ensemble. */
export function descriptionFaults(reads) {
  const first = new Map();
  return reads.flatMap((read) => {
    const { file, line, name, description } = read;
    if (description === null) {
      return [{ file, line, message: `\`${name}\` n'a pas de \`@AgentRead("…")\`` }];
    }
    if (description.length < MIN_DESCRIPTION) {
      return [{ file, line, message: `\`${name}\` : phrase trop courte, « ${description} »` }];
    }
    const key = description.toLowerCase();
    const twin = first.get(key);
    if (twin === undefined) {
      first.set(key, read);
      return [];
    }
    return [
      { file, line, message: `\`${name}\` a la même phrase que ${twin.file}:${String(twin.line)}` },
    ];
  });
}

/** La ligne où un `@QueryHandler` reçoit de quoi écrire, ou `null`. */
export function writingHandlerLine(source) {
  if (!/^@QueryHandler\(/mu.test(source)) return null;
  const match = WRITER.exec(source);
  return match === null ? null : lineAt(source, match.index);
}

function* sources(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) yield* sources(full);
    } else if (entry.endsWith(".ts")) {
      yield full;
    }
  }
}

function main() {
  const found = [];
  const reads = [];
  const old = new Set();
  for (const path of sources(SRC)) {
    const source = readFileSync(path, "utf8");
    const file = relative(ROOT, path);
    if (path.endsWith(".controller.ts")) {
      reads.push(...describedReadsIn(source).map((read) => ({ file, ...read })));
      for (const { line, name } of writingReadsIn(source)) {
        if (OLD_ADDRESSES.has(`${file}#${name}`)) old.add(`${file}#${name}`);
        else found.push({ file, line, message: `\`${name}\` est un GET qui exécute une commande` });
      }
    }
    const line = writingHandlerLine(source);
    if (line !== null) {
      found.push({ file, line, message: "ce handler de lecture reçoit de quoi écrire" });
    }
  }
  for (const gone of OLD_ADDRESSES) {
    if (old.has(gone)) continue;
    const [file] = gone.split("#");
    found.push({ file, line: 1, message: `\`${gone}\` n'écrit plus : le retirer d'OLD_ADDRESSES` });
  }
  const faults = descriptionFaults(reads);
  if (faults.length > 0) {
    console.error(`\n${FAIL} agent-reads\n`);
    for (const fault of faults) flag(fault);
    console.error(
      "\n   L'agent choisit sa lecture sur cette phrase. Poser sur la route\n" +
        '   `@AgentRead("ce qu\'elle rend, et ce qui la distingue de sa voisine")`.\n',
    );
    if (found.length === 0) process.exit(1);
  }
  if (found.length > 0) {
    console.error(`\n${FAIL} agent-reads\n`);
    for (const { file, line, message } of found) flag({ file, line, message });
    console.error(
      "\n   Un GET se rejoue, se précharge et s'essaie : il ne doit rien écrire.\n" +
        "   Faire du geste un `@Post`, qui écrit puis rend sa réponse, ou sortir\n" +
        "   l'écriture de la lecture.\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} agent-reads : ${String(reads.length)} lecture(s) décrites ; ${String(old.size)} ancienne(s) adresse(s) GET qui écrivent, à retirer.`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
