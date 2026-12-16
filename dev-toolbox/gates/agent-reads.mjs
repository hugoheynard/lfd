#!/usr/bin/env node
/**
 * Gate : **l'annuaire de l'agent dit ce que rend chaque lecture, et n'en offre
 * aucune qui écrit.**
 *
 * `platform/agent-reads` offre à l'agent toutes les lectures `GET` de l'équipe,
 * décrites par les contrôleurs. Quelques `GET` écrivent pourtant : un
 * téléchargement bancaire laisse une trace, le cockpit inscrit ce qu'il a
 * montré. L'agent qui les essaierait pour chercher une réponse remplirait ces
 * historiques.
 *
 * Elle refuse :
 *
 * - dans un contrôleur, un `@Get` qui exécute une commande sans `@NotForAgent` ;
 * - un `@QueryHandler` qui reçoit de quoi écrire (`CommandBus`,
 *   `ActivityRecorder`), sauf ceux d'`ADMITTED`, dont la route porte
 *   `@NotForAgent`.
 *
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

/** Les lectures qui écrivent à dessein ; leur route porte `@NotForAgent`. */
const ADMITTED = new Set([
  "apps/lfd-api/src/lafoliecoffee/growth/application/queries/get-cockpit.handler.ts",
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

/** Les `@Get` d'une source qui exécutent une commande : combien, et ceux sans exclusion. */
export function writingReadsIn(source) {
  const tree = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const violations = [];
  let excluded = 0;
  const visit = (node) => {
    if (ts.isMethodDeclaration(node) && COMMAND.test(node.body?.getText() ?? "")) {
      const names = decoratorsOf(node);
      if (names.includes("Get")) {
        if (names.includes("NotForAgent")) excluded += 1;
        else
          violations.push({ line: lineAt(source, node.getStart(tree)), name: node.name.getText() });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return { excluded, violations };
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
 * `describe-agent-reads.ts` : hors de l'équipe, `@NotForAgent`, fichiers.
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
      if (!staff || !names.includes("Get") || names.includes("NotForAgent")) continue;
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
  let excluded = 0;
  for (const path of sources(SRC)) {
    const source = readFileSync(path, "utf8");
    const file = relative(ROOT, path);
    if (path.endsWith(".controller.ts")) {
      reads.push(...describedReadsIn(source).map((read) => ({ file, ...read })));
      const result = writingReadsIn(source);
      excluded += result.excluded;
      for (const { line, name } of result.violations) {
        found.push({ file, line, message: `\`${name}\` est un GET qui exécute une commande` });
      }
    }
    const line = ADMITTED.has(file) ? null : writingHandlerLine(source);
    if (line !== null) {
      found.push({ file, line, message: "ce handler de lecture reçoit de quoi écrire" });
    }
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
      "\n   L'agent lirait cette route en cherchant une réponse, et elle écrirait.\n" +
        '   Poser `@NotForAgent("ce qu\'elle écrit")` sur la route, ou sortir\n' +
        "   l'écriture de la lecture.\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} agent-reads : ${String(reads.length)} lecture(s) décrites ; ${String(excluded + ADMITTED.size)} exclues parce qu'elles écrivent.`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
