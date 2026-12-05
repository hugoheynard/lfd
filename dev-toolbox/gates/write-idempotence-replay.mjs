/**
 * La couverture du rejeu, tenue en statique par la porte `write-idempotence`
 * (`documentation/ops/l-idempotence-des-ecritures.md`, § 8, J3).
 *
 * L'e2e `apps/lfd-api/test/write-replay.e2e-spec.ts` rejoue chaque route
 * « par intention » ; une route sans scénario est inscrite dans
 * `write-replay/replay-debt.ts`. Ses quatre contrôles de couverture ne lisent
 * que des fichiers, mais ne tournaient qu'en CI, derrière le Postgres des e2e :
 * six runs rouges (47282265428, 46863368490, 46157114498, 46126581220…) pour
 * une route rangée sans scénario ou un scénario resté sur une route renommée.
 * La porte les refuse au pre-push.
 *
 * Elle lit les clés `routeKey("fichier", "méthode")` des fichiers de
 * scénarios importés par `replay-scenarios.ts`, et les littéraux du tableau
 * `UNREPLAYED` de la dette. Elle ne prouve pas qu'un scénario rejoue sa
 * route (le chemin, le corps, la base) : c'est l'e2e qui le fait, et il
 * reste. Une clé écrite autrement qu'en `routeKey` à deux littéraux n'est pas
 * vue — d'où l'auto-contrôle : aucun scénario lu, la porte échoue.
 */
import { dirname, join } from "node:path";

import ts from "typescript";

export const REPLAY_DIR = "apps/lfd-api/test/write-replay";
export const REPLAY_REGISTRY = `${REPLAY_DIR}/replay-scenarios.ts`;
export const REPLAY_DEBT_FILE = `${REPLAY_DIR}/replay-debt.ts`;
const SRC_PREFIX = "apps/lfd-api/src/";

const parse = (path, source) =>
  ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const lineOf = (file, node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;

const literal = (node) =>
  node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : null;

/** Les constantes de premier niveau d'un fichier : nom → initialiseur. */
function constantsOf(file) {
  const map = new Map();
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const d of statement.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.initializer) map.set(d.name.text, d.initializer);
    }
  }
  return map;
}

/**
 * La valeur d'une chaîne écrite en littéral, en gabarit ou par une constante
 * du même fichier (`${HTTP}/x.controller.ts`) ; `null` si elle ne se résout pas.
 */
function stringValue(node, constants, depth = 0) {
  if (node === undefined || depth > 8) return null;
  const direct = literal(node);
  if (direct !== null) return direct;
  if (ts.isIdentifier(node)) return stringValue(constants.get(node.text), constants, depth + 1);
  if (ts.isTemplateExpression(node)) {
    let out = node.head.text;
    for (const span of node.templateSpans) {
      const part = stringValue(span.expression, constants, depth + 1);
      if (part === null) return null;
      out += part + span.literal.text;
    }
    return out;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = stringValue(node.left, constants, depth + 1);
    const right = stringValue(node.right, constants, depth + 1);
    return left === null || right === null ? null : left + right;
  }
  return null;
}

/** Les fichiers de scénarios que le registre importe (relatifs, `.ts`). */
export function registeredScenarioFiles(source) {
  const file = parse(REPLAY_REGISTRY, source);
  return file.statements
    .filter((s) => ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier))
    .filter((s) => !s.importClause?.isTypeOnly && s.moduleSpecifier.text.startsWith("."))
    .map((s) => join(dirname(REPLAY_REGISTRY), s.moduleSpecifier.text).replace(/\.js$/, ".ts"))
    .filter((path) => path.endsWith("-scenarios.ts"));
}

/**
 * Les clés `routeKey(fichier, méthode)` d'un fichier de scénarios :
 * `[{ route, file, line }]`, `route` à `null` si un argument ne se résout pas.
 */
export function scenarioKeysIn(path, source) {
  const file = parse(path, source);
  const constants = constantsOf(file);
  const found = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "routeKey"
    ) {
      const [controller, method] = node.arguments.map((a) => stringValue(a, constants));
      const route = controller && method ? `${SRC_PREFIX}${controller}#${method}` : null;
      found.push({ route, file: path, line: lineOf(file, node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/**
 * Les inscriptions de la dette (`UNREPLAYED`) et son plafond : `{ entries,
 * ceiling }`, `entries` à `null` si le tableau est introuvable.
 */
export function replayDebtIn(path, source) {
  const file = parse(path, source);
  let entries = null;
  let ceiling = null;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = node.initializer;
      if (node.name.text === "UNREPLAYED" && ts.isArrayLiteralExpression(init)) {
        entries = init.elements
          .filter((e) => literal(e) !== null)
          .map((e) => ({ route: `${SRC_PREFIX}${literal(e)}`, file: path, line: lineOf(file, e) }));
      }
      if (node.name.text === "REPLAY_DEBT_CEILING" && ts.isNumericLiteral(init)) {
        ceiling = { value: Number(init.text), line: lineOf(file, node) };
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { entries, ceiling };
}

/**
 * Les fautes de couverture. `routes` : les routes d'écriture classées
 * (`{ file, method, line, case }`) ; `scenarios` : les clés lues ; `debt` :
 * ce que `replayDebtIn` a lu.
 */
export function replayCoverageFailures(routes, scenarios, debt) {
  const failures = [];
  const intent = new Map(
    routes.filter((r) => r.case === "intent").map((r) => [`${r.file}#${r.method}`, r]),
  );
  const covered = new Set(scenarios.map((s) => s.route).filter((r) => r !== null));
  const owed = new Set((debt.entries ?? []).map((d) => d.route));
  if (scenarios.length === 0 || debt.entries === null) {
    // sans ligne : l'auto-contrôle juge la lecture entière, pas un endroit
    failures.push({
      file: debt.entries === null ? REPLAY_DEBT_FILE : REPLAY_REGISTRY,
      message:
        "couverture du rejeu illisible (aucun routeKey(...) lu, ou pas de tableau UNREPLAYED) : la porte ne vérifierait plus rien ; rétablir la forme ou adapter write-idempotence-replay.mjs",
    });
    return failures;
  }
  for (const [route, at] of intent) {
    if (covered.has(route) || owed.has(route)) continue;
    failures.push({
      file: at.file,
      line: at.line,
      message: `${at.method} — route « par intention » sans scénario de rejeu : en écrire un dans ${REPLAY_DIR}/*-scenarios.ts (routeKey), ou l'inscrire dans ${REPLAY_DEBT_FILE} en montant le plafond`,
    });
  }
  for (const s of scenarios) {
    if (s.route === null) {
      failures.push({
        file: s.file,
        line: s.line,
        message:
          "clé de scénario que la porte ne résout pas : écrire routeKey(...) avec des littéraux, des gabarits ou des constantes du fichier",
      });
      continue;
    }
    if (intent.has(s.route)) continue;
    failures.push({
      file: s.file,
      line: s.line,
      message: `scénario pour ${s.route}, qui n'est plus une route « par intention » (disparue, renommée ou rangée autrement) : le repointer sur la route actuelle, ou le retirer`,
    });
  }
  for (const d of debt.entries) {
    if (!intent.has(d.route)) {
      failures.push({
        file: d.file,
        line: d.line,
        message: `dette de rejeu pour ${d.route}, qui n'est plus une route « par intention » : la retirer d'UNREPLAYED et baisser REPLAY_DEBT_CEILING`,
      });
    } else if (covered.has(d.route)) {
      failures.push({
        file: d.file,
        line: d.line,
        message: `${d.route} a un scénario et reste inscrite dans la dette de rejeu : la retirer d'UNREPLAYED et baisser REPLAY_DEBT_CEILING`,
      });
    }
  }
  if (debt.ceiling !== null && debt.ceiling.value !== debt.entries.length) {
    failures.push({
      file: REPLAY_DEBT_FILE,
      line: debt.ceiling.line,
      message: `REPLAY_DEBT_CEILING vaut ${debt.ceiling.value} pour ${debt.entries.length} inscription(s) : le plafond suit la dette, l'aligner (il ne fait que baisser)`,
    });
  }
  return failures;
}
