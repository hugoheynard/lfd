#!/usr/bin/env node
/**
 * Gate : **une lecture qui écrit n'est pas dans l'annuaire de l'agent.**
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
  let excluded = 0;
  for (const path of sources(SRC)) {
    const source = readFileSync(path, "utf8");
    const file = relative(ROOT, path);
    if (path.endsWith(".controller.ts")) {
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
    `${OK} agent-reads : ${String(excluded + ADMITTED.size)} lecture(s) qui écrivent, toutes hors de l'annuaire.`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
