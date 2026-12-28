#!/usr/bin/env node
/**
 * Gate : **ce qui passe sur le fil est typé par le contrat** — dans les deux
 * sens, à chaque appel des écrans (décidé par Hugo le 2026-12-06).
 *
 * Un appel `http.post(url, body)` sans type de réponse, ou typé par une
 * interface déclarée dans le front, compile tant que le serveur change : le
 * contrat `@lfd/contracts` dit la forme, l'écran en garde une copie qui dérive
 * sans que rien ne rougisse. Le découpage de `contracts` par audience l'a
 * montré : sept contrats décrivaient une route qu'un front appelait sans en
 * importer le type (`documentation/ci-cd/plan-decoupage-contracts.md`).
 *
 * ## Ce qui est tenu, au compilateur
 *
 * Pour chaque appel d'un `HttpClient` (`get`, `post`, `put`, `patch`,
 * `delete`, `request`) des deux fronts, hors specs :
 *
 * 1. **La réponse** déclare son type, et ce type vient d'un paquet de contrats
 *    (`@lfd/contracts`, `@lfd/pim-contracts`, `@lfd/ops-contract`,
 *    `@lfd/mail-blocks`) — tableaux,
 *    unions, `Record`, `Readonly`… de types de contrat compris. Seuls `void`
 *    et un fichier (`Blob`, `ArrayBuffer`, `responseType: 'blob' | 'text' |
 *    'arraybuffer'`) s'en passent. Un `string` ou un `number` nu n'est pas un
 *    contrat : le serveur renvoie une vue nommée (`CreatedView`…).
 * 2. **Le corps** d'un `post` / `put` / `patch` est d'un type de contrat :
 *    une variable ou un paramètre DÉCLARÉ de ce type, ou un littéral
 *    `satisfies` ce type, ou un `FormData` (l'envoi d'un fichier), ou le
 *    `JSON.stringify` d'une valeur d'un type de contrat (un corps
 *    `text/plain`). Un type inféré ne compte pas : il ne dit rien du contrat,
 *    il dit ce que l'écran a assemblé.
 *
 * Le type est jugé sur ce qui est ÉCRIT, chaque nom résolu jusqu'à sa
 * déclaration : `type X = z.infer<…>` perd son nom dans le type calculé. Un
 * paramètre de type (`request<T>`) passe : le helper ne se juge pas.
 *    Un corps vide (`{}`, `null`, `undefined`) passe.
 *
 * ## Dette comptée, en baisse seulement
 *
 * `api-types-debt.json` compte les appels fautifs PAR FICHIER au premier
 * passage. Un fichier hors liste en faute échoue ; un fichier qui en gagne
 * échoue ; un fichier qui en perd doit voir son compte baissé (`--write-debt`,
 * qui refuse de monter). Un fichier neuf est donc propre d'emblée.
 *
 * Usage : `pnpm gate api-types` ; `--write-debt` réécrit la dette à la
 * baisse. Tests : `node --test dev-toolbox/__tests__/api-types.test.mjs`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { FAIL, OK, flag } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const DEBT_FILE = "dev-toolbox/gates/api-types-debt.json";

const FRONTS = [
  { dir: "apps/lfc-ecommerce-frontend", tsconfig: "tsconfig.app.json" },
  { dir: "apps/lfd-backoffice-frontend", tsconfig: "tsconfig.app.json" },
  { dir: "apps/folie-event-public-frontend", tsconfig: "tsconfig.app.json" },
  { dir: "apps/folie-event-door", tsconfig: "tsconfig.app.json" },
];
const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "request"]);
const BODY_METHODS = new Set(["post", "put", "patch"]);
const CONTRACT_PACKAGES = [
  "/packages/contracts/",
  "/packages/pim-contracts/",
  "/packages/ops-contract/",
  "/packages/folie-event-contracts/",
  // Les blocs d'e-mail : leur forme est partagée par l'API et l'éditeur du back-office.
  "/packages/mail-blocks/",
];
/** Les génériques de la bibliothèque standard qu'on traverse pour juger leurs arguments. */
const WRAPPERS = new Set([
  "Array",
  "ReadonlyArray",
  "Record",
  "Readonly",
  "Partial",
  "Pick",
  "Omit",
  "Required",
]);
const FILE_TYPES = new Set(["Blob", "ArrayBuffer"]);

/**
 * Le verdict, pur : les fautes comptées par fichier contre la dette inscrite.
 *
 * @param {Record<string, number>} counts fichier → appels fautifs mesurés
 * @param {Record<string, number>} debt fichier → appels admis
 * @returns {{ over: string[], stale: string[] }} `over` : fichiers qui
 *   dépassent leur dette ; `stale` : fichiers dont la dette est trop haute
 */
export function verdict(counts, debt) {
  const over = [];
  const stale = [];
  for (const [file, count] of Object.entries(counts)) {
    if (count > (debt[file] ?? 0)) over.push(file);
  }
  for (const [file, admitted] of Object.entries(debt)) {
    if ((counts[file] ?? 0) < admitted) stale.push(file);
  }
  return { over: over.sort(), stale: stale.sort() };
}

/** La dette réécrite à la baisse : jamais un compte plus haut que l'inscrit. */
export function lowered(counts, debt) {
  return Object.fromEntries(
    Object.entries(debt)
      .map(([file, admitted]) => [file, Math.min(admitted, counts[file] ?? 0)])
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

function fromContract(declaration) {
  const file = realpathSync(declaration.getSourceFile().fileName);
  return CONTRACT_PACKAGES.some((pkg) => file.includes(pkg));
}

/**
 * Le type ÉCRIT est-il un contrat ? On juge la syntaxe, nom par nom résolu
 * jusqu'à sa déclaration : un `type X = z.infer<typeof xSchema>` perd son nom
 * dans le type calculé, pas dans le texte.
 */
function isContractNode(checker, node, allowVoid) {
  switch (node.kind) {
    case ts.SyntaxKind.VoidKeyword:
    case ts.SyntaxKind.UndefinedKeyword:
      return allowVoid;
    case ts.SyntaxKind.LiteralType:
      return allowVoid && node.literal.kind === ts.SyntaxKind.NullKeyword;
    case ts.SyntaxKind.StringKeyword:
      // Une clé de `Record<string, X>` ; jamais une réponse à elle seule.
      return false;
    default:
      break;
  }
  if (ts.isParenthesizedTypeNode(node)) return isContractNode(checker, node.type, allowVoid);
  if (ts.isTypeOperatorNode(node)) return isContractNode(checker, node.type, allowVoid);
  if (ts.isArrayTypeNode(node)) return isContractNode(checker, node.elementType, false);
  if (ts.isUnionTypeNode(node))
    return node.types.every((t) => isContractNode(checker, t, allowVoid));
  if (ts.isTypeQueryNode(node)) return false;
  if (!ts.isTypeReferenceNode(node)) return false;
  let symbol = checker.getSymbolAtLocation(
    ts.isIdentifier(node.typeName) ? node.typeName : node.typeName.right,
  );
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  if (!symbol) return false;
  // Un paramètre de type (`request<T>`) : le helper ne se juge pas, ses appelants si.
  if (symbol.flags & ts.SymbolFlags.TypeParameter) return true;
  if (FILE_TYPES.has(symbol.name)) return allowVoid;
  if (symbol.declarations?.some(fromContract)) return true;
  if (WRAPPERS.has(symbol.name)) {
    return (node.typeArguments ?? []).every(
      (t) => t.kind === ts.SyntaxKind.StringKeyword || isContractNode(checker, t, false),
    );
  }
  return false;
}

/** Le type déclaré d'une variable ou d'un paramètre, tel qu'il est écrit. */
function declaredTypeNode(checker, identifier) {
  let symbol = checker.getSymbolAtLocation(identifier);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const declaration = symbol?.valueDeclaration;
  return declaration &&
    (ts.isVariableDeclaration(declaration) ||
      ts.isParameter(declaration) ||
      ts.isPropertyDeclaration(declaration))
    ? declaration.type
    : undefined;
}

function bodyIsContract(checker, body) {
  if (!body) return true;
  if (
    body.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(body) && body.text === "undefined")
  )
    return true;
  if (ts.isObjectLiteralExpression(body) && body.properties.length === 0) return true;
  if (ts.isSatisfiesExpression(body)) return isContractNode(checker, body.type, false);
  // Un corps sérialisé à la main (`text/plain` d'une balise sans pré-vol CORS) :
  // c'est ce qu'on sérialise qui doit être d'un type de contrat.
  if (
    ts.isCallExpression(body) &&
    body.expression.getText() === "JSON.stringify" &&
    body.arguments.length === 1
  ) {
    return bodyIsContract(checker, body.arguments[0]);
  }
  // L'envoi d'un fichier : un formulaire multipart n'a pas de forme JSON.
  if (checker.typeToString(checker.getTypeAtLocation(body)) === "FormData") return true;
  if (ts.isIdentifier(body)) {
    const type = declaredTypeNode(checker, body);
    return type !== undefined && isContractNode(checker, type, false);
  }
  return false;
}

const isFileResponse = (call) =>
  call.arguments.some((a) => /responseType:\s*['"](blob|text|arraybuffer)['"]/u.test(a.getText()));

/** Les appels fautifs d'un front : `{ file, line, message }`. */
function scan({ dir, tsconfig }) {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(ROOT, dir, tsconfig),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      },
    },
  );
  const roots = execFileSync("git", ["ls-files", "--", `${dir}/src`], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts") && !f.includes("/__tests__/"))
    .map((f) => join(ROOT, f));
  const program = ts.createProgram(roots, { ...config.options, noEmit: true });
  return findFaults(program, roots, ROOT);
}

/**
 * Les appels fautifs d'un programme déjà construit, parmi les fichiers `roots`
 * (chemins absolus) — `{ file, line, message }`, `file` relatif à `root`.
 */
export function findFaults(program, roots, root) {
  const checker = program.getTypeChecker();
  const faults = [];
  for (const source of program.getSourceFiles()) {
    if (!roots.includes(source.fileName)) continue;
    const file = relative(root, source.fileName);
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        HTTP_METHODS.has(node.expression.name.text) &&
        checker.typeToString(checker.getTypeAtLocation(node.expression.expression)) === "HttpClient"
      ) {
        const method = node.expression.name.text;
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (!isFileResponse(node)) {
          const typeNode = node.typeArguments?.[0];
          if (!typeNode) {
            faults.push({
              file,
              line,
              message: `${method} sans type de réponse — nommer le contrat (ou void)`,
            });
          } else if (!isContractNode(checker, typeNode, true)) {
            faults.push({
              file,
              line,
              message: `${method}<${typeNode.getText()}> — la réponse n'est pas un type de contrat`,
            });
          }
        }
        if (BODY_METHODS.has(method) && !bodyIsContract(checker, node.arguments[1])) {
          faults.push({
            file,
            line,
            message: `${method} : le corps n'est pas d'un type de contrat (variable typée ou \`satisfies\`)`,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return faults;
}

function main(argv) {
  const faults = FRONTS.flatMap(scan);
  const counts = {};
  for (const f of faults) counts[f.file] = (counts[f.file] ?? 0) + 1;
  const debtPath = join(ROOT, DEBT_FILE);
  const debt = JSON.parse(readFileSync(debtPath, "utf8")).files;
  const write = (files) =>
    writeFileSync(
      debtPath,
      JSON.stringify(
        {
          $comment:
            "Les appels des écrans pas encore typés par un contrat, comptés par fichier (pnpm gate api-types). Une dette qui ne peut que décroître : `node dev-toolbox/gates/api-types.mjs --write-debt` la réécrit à la baisse, jamais à la main pour ajouter.",
          files,
        },
        null,
        2,
      ) + "\n",
    );
  if (argv.includes("--write-debt")) {
    write(lowered(counts, debt));
    console.log(`${OK} api-types : dette réécrite à la baisse`);
    return 0;
  }
  const { over, stale } = verdict(counts, debt);
  if (over.length === 0 && stale.length === 0) {
    const total = Object.values(debt).reduce((a, b) => a + b, 0);
    console.log(
      `${OK} api-types : aucun appel de plus ; dette ${total} appels dans ${Object.keys(debt).length} fichiers`,
    );
    return 0;
  }
  console.error(`\n${FAIL} api-types\n`);
  for (const f of faults.filter((x) => over.includes(x.file))) flag(f);
  for (const file of stale) {
    // sans ligne : une dette trop haute concerne le fichier entier, pas un appel.
    flag({
      file,
      message: `dette ${debt[file]}, mesuré ${counts[file] ?? 0} — baisser : node dev-toolbox/gates/api-types.mjs --write-debt`,
    });
  }
  return 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
