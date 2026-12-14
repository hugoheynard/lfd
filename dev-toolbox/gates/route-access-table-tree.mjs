/**
 * La lecture statique de l'arbre de routes du back-office, pour la porte
 * `route-access-table` : chaque route, son chemin complet, si elle rend un
 * écran, et les permissions que ses gardes déclarent.
 *
 * Lit par l'AST TypeScript, en suivant les constantes du fichier et celles
 * importées par un chemin relatif : `...commercialRoutes`,
 * `canActivate: COUNTER_ORDER_GUARDS`, et le sous-arbre chargé à la demande
 * `loadChildren: () => import('./x').then((m) => m.routes)`. Ce qui ne se résout pas sans exécuter
 * le code — un garde dont les permissions sortent d'un appel
 * (`anyPermissionGuard(...adminEntryPermissions())`) — est marqué `unknown`,
 * jamais deviné.
 */
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import ts from "typescript";

/** Un fichier lu : sa source, ses constantes, ses fonctions, ses imports. */
export function parseModule(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const constants = new Map();
  const functions = new Set();
  const imports = new Map();
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer) constants.set(d.name.text, d.initializer);
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      functions.add(statement.name.text);
    } else if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const bindings = statement.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const element of bindings.elements) {
        const imported = (element.propertyName ?? element.name).text;
        imports.set(element.name.text, { from: statement.moduleSpecifier.text, imported });
      }
    }
  }
  return { path, file, constants, functions, imports };
}

const unwrap = (node) =>
  ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)
    ? unwrap(node.expression)
    : node;

const lineOf = (module, node) =>
  module.file.getLineAndCharacterOfPosition(node.getStart(module.file)).line + 1;

/**
 * Un lecteur de modules : `load(chemin)` → module, mis en cache.
 * `replacements` (`chemin → chemin`) rejoue les `fileReplacements` du build
 * que la suite compile : le module garde son chemin, sa source est l'autre.
 */
export function moduleLoader(
  readSource = (path) => readFileSync(path, "utf8"),
  replacements = new Map(),
) {
  const cache = new Map();
  return (path) => {
    if (!cache.has(path)) {
      cache.set(path, parseModule(path, readSource(replacements.get(path) ?? path)));
    }
    return cache.get(path);
  };
}

/** Ce qu'un identifiant désigne : une constante, une fonction, ou `null`. */
function resolve(name, module, load) {
  if (module.constants.has(name))
    return { kind: "const", init: module.constants.get(name), module };
  if (module.functions.has(name)) return { kind: "function" };
  const link = module.imports.get(name);
  if (!link || !link.from.startsWith(".")) return link ? { kind: "external" } : null;
  const target = normalize(join(dirname(module.path), `${link.from}.ts`));
  let other;
  try {
    other = load(target);
  } catch {
    return null;
  }
  return resolve(link.imported, other, load);
}

const literal = (node) =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;

function guardCall(call) {
  const callee = ts.isIdentifier(call.expression) ? call.expression.text : null;
  if (callee !== "permissionGuard" && callee !== "anyPermissionGuard") return [{ other: true }];
  const args = call.arguments.map(literal);
  if (args.some((arg) => arg === null)) return [{ unknown: true }];
  return callee === "permissionGuard" ? [{ permission: args[0] }] : [{ anyOf: args }];
}

/** Les gardes d'un `canActivate` : `{ permission } | { anyOf } | { other } | { unknown }`. */
export function guardsOf(expression, module, load) {
  const node = unwrap(expression);
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap((element) =>
      ts.isSpreadElement(element)
        ? guardsOf(element.expression, module, load)
        : guardsOf(element, module, load),
    );
  }
  if (ts.isCallExpression(node)) return guardCall(node);
  // Un garde écrit en fonction ne porte pas de permission que la table relise.
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return [{ other: true }];
  if (ts.isIdentifier(node)) {
    const target = resolve(node.text, module, load);
    if (target === null) return [{ unknown: true }];
    if (target.kind === "const") return guardsOf(target.init, target.module, load);
    return [{ other: true }];
  }
  return [{ unknown: true }];
}

function property(object, name) {
  return object.properties.find(
    (p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === name,
  );
}

/**
 * Toutes les routes d'un tableau, aplaties : `{ path, file, line, screen,
 * guards, unresolved }`. `unresolved` dit qu'un élément ou un chemin n'a pas
 * pu être lu.
 */
export function flattenRoutes(expression, module, load, prefix = "") {
  const node = unwrap(expression);
  if (ts.isIdentifier(node)) {
    const target = resolve(node.text, module, load);
    if (target?.kind !== "const") {
      return [
        { path: prefix, file: module.path, line: lineOf(module, node), unresolved: node.text },
      ];
    }
    return flattenRoutes(target.init, target.module, load, prefix);
  }
  if (!ts.isArrayLiteralExpression(node)) {
    return [{ path: prefix, file: module.path, line: lineOf(module, node), unresolved: "tableau" }];
  }
  return node.elements.flatMap((element) =>
    ts.isSpreadElement(element)
      ? flattenRoutes(element.expression, module, load, prefix)
      : routeOf(unwrap(element), module, load, prefix),
  );
}

function routeOf(node, module, load, prefix) {
  if (!ts.isObjectLiteralExpression(node)) {
    return [{ path: prefix, file: module.path, line: lineOf(module, node), unresolved: "route" }];
  }
  const pathProperty = property(node, "path");
  const own = pathProperty ? literal(pathProperty.initializer) : "";
  const line = lineOf(module, pathProperty ?? node);
  const path = [prefix, own ?? "?"].filter((part) => part !== "").join("/");
  const canActivate = property(node, "canActivate");
  const children = property(node, "children");
  const lazy = property(node, "loadChildren");
  const route = {
    path,
    file: module.path,
    line,
    screen: Boolean(property(node, "loadComponent") || property(node, "component")),
    guards: canActivate ? guardsOf(canActivate.initializer, module, load) : [],
    ...(own === null ? { unresolved: "chemin" } : {}),
  };
  const below = children
    ? flattenRoutes(children.initializer, module, load, path)
    : lazy
      ? lazyRoutes(lazy.initializer, module, load, path)
      : [];
  return [route, ...below];
}

/**
 * Le sous-arbre d'un `loadChildren`, lu dans le fichier qu'il importe. Seule la
 * forme `() => import('./x').then((m) => m.nom)` se lit ; une autre est
 * signalée illisible, jamais ignorée.
 */
function lazyRoutes(initializer, module, load, prefix) {
  const target = lazyTarget(unwrap(initializer));
  const unreadable = [
    {
      path: prefix,
      file: module.path,
      line: lineOf(module, initializer),
      unresolved: "loadChildren",
    },
  ];
  if (!target || !target.from.startsWith(".")) return unreadable;
  let other;
  try {
    other = load(normalize(join(dirname(module.path), `${target.from}.ts`)));
  } catch {
    return unreadable;
  }
  const init = other.constants.get(target.name);
  return init ? flattenRoutes(init, other, load, prefix) : unreadable;
}

/** `() => import('./x').then((m) => m.nom)` → `{ from: './x', name: 'nom' }`. */
function lazyTarget(node) {
  if (!ts.isArrowFunction(node)) return null;
  const call = unwrap(node.body);
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)) return null;
  if (call.expression.name.text !== "then") return null;
  const imported = unwrap(call.expression.expression);
  if (!ts.isCallExpression(imported) || imported.expression.kind !== ts.SyntaxKind.ImportKeyword)
    return null;
  const from = literal(imported.arguments[0]);
  const pick = call.arguments[0] ? unwrap(call.arguments[0]) : null;
  if (from === null || !pick || !ts.isArrowFunction(pick)) return null;
  const body = unwrap(pick.body);
  return ts.isPropertyAccessExpression(body) ? { from, name: body.name.text } : null;
}
