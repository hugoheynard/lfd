/**
 * **La table des routes de l'API, lue dans les sources** — pour `route-collisions`.
 *
 * Nest compose le chemin complet d'une route en trois morceaux : le préfixe
 * que `RouterModule.register` monte sur le MODULE qui déclare le contrôleur
 * (et sur lui seul : un module importé par ce module n'hérite de rien), le
 * chemin de `@Controller(...)`, puis celui du décorateur de méthode. Ce
 * fichier lit les trois sans charger Nest : du texte, des parenthèses
 * équilibrées, et un petit lecteur pour l'arbre de `RouterModule`.
 *
 * 🔴 Ce qu'il ne sait pas lire, il le RAPPORTE au lieu de l'ignorer : un
 * argument de décorateur qui n'est ni une chaîne, ni une liste de chaînes, ni
 * une constante du même fichier rendrait sinon une route invisible, et la
 * porte se tairait exactement là où elle devait parler.
 */

const HTTP_DECORATORS = ["Get", "Post", "Put", "Patch", "Delete", "All", "Head", "Options"];

/** Le texte entre `open` (à `start`) et sa fermeture, chaînes et commentaires sautés. */
export function balanced(source, start, open = "(", close = ")") {
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"' || char === "'" || char === "`") {
      i = skipString(source, i);
      continue;
    }
    if (char === "/" && source[i + 1] === "/") {
      i = source.indexOf("\n", i);
      if (i === -1) return null;
      continue;
    }
    if (char === "/" && source[i + 1] === "*") {
      i = source.indexOf("*/", i) + 1;
      continue;
    }
    if (char === open) depth += 1;
    if (char === close) {
      depth -= 1;
      if (depth === 0) return { inner: source.slice(start + 1, i), end: i };
    }
  }
  return null;
}

function skipString(source, start) {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i += 1) {
    if (source[i] === "\\") {
      i += 1;
    } else if (source[i] === quote) {
      return i;
    }
  }
  return source.length;
}

/**
 * Le texte, commentaires remplacés par des blancs — longueur et lignes
 * gardées. Un JSDoc qui cite `@Controller("admin/catalog")` n'est pas une route.
 */
export function blankComments(source) {
  let out = "";
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"' || char === "'" || char === "`") {
      const end = skipString(source, i);
      out += source.slice(i, end + 1);
      i = end;
      continue;
    }
    const line = char === "/" && source[i + 1] === "/";
    const block = char === "/" && source[i + 1] === "*";
    if (!line && !block) {
      out += char;
      continue;
    }
    const found = line ? source.indexOf("\n", i) : source.indexOf("*/", i + 2) + 2;
    const end = found <= 1 ? source.length : found;
    out += source.slice(i, end).replace(/[^\n]/gu, " ");
    i = end - 1;
  }
  return out;
}

/** Les constantes `const X = "…"` et `const X = ["…", …]` d'un fichier. */
export function fileConstants(source) {
  const constants = new Map();
  for (const match of source.matchAll(/\bconst\s+(\w+)\s*=\s*("[^"]*"|'[^']*'|\[[^\]]*\])/gu)) {
    const value = literalPaths(match[2], new Map());
    if (value !== null) constants.set(match[1], value);
  }
  return constants;
}

/**
 * Les chemins qu'un argument de décorateur désigne — `[""]` s'il est vide,
 * `null` s'il n'est pas lisible.
 */
export function literalPaths(expression, constants) {
  const text = expression.trim().replace(/,$/u, "").trim();
  if (text === "") return [""];
  const quoted = /^(["'])([^"'`]*)\1$/u.exec(text);
  if (quoted !== null) return [quoted[2]];
  const template = /^`([^`]*)`$/u.exec(text);
  if (template !== null) return substitute(template[1], constants);
  if (text.startsWith("[") && text.endsWith("]")) {
    const items = text
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const paths = items.map((item) => literalPaths(item, constants));
    return paths.some((path) => path === null || path.length !== 1) ? null : paths.flat();
  }
  if (/^\w+$/u.test(text)) return constants.get(text) ?? null;
  const object = /^\{\s*path\s*:\s*([^,}]+)[\s\S]*\}$/u.exec(text);
  if (object !== null) return literalPaths(object[1], constants);
  return null;
}

function substitute(template, constants) {
  let unresolved = false;
  const value = template.replace(/\$\{(\w+)\}/gu, (_, name) => {
    const found = constants.get(name);
    if (found === undefined || found.length !== 1) {
      unresolved = true;
      return "";
    }
    return found[0];
  });
  return unresolved ? null : [value];
}

/** `"/a//b/:id/"` → `"/a/b/:"` : un paramètre en vaut un autre pour Nest. */
export function normalisePath(...parts) {
  const segments = parts
    .join("/")
    .split("/")
    .filter((segment) => segment !== "")
    .map((segment) => (segment.startsWith(":") ? ":" : segment));
  return `/${segments.join("/")}`;
}

/**
 * Les contrôleurs d'un fichier : leur classe, leurs chemins, leurs routes, et
 * ce qui n'a pas pu être lu.
 */
export function controllersOf(raw) {
  const source = blankComments(raw);
  const constants = fileConstants(source);
  const starts = [...source.matchAll(/@Controller\(/gu)].map((match) => match.index);
  return starts.map((start, index) => {
    const argument = balanced(source, start + "@Controller".length);
    const end = starts[index + 1] ?? source.length;
    const className = /class\s+(\w+)/u.exec(source.slice(argument?.end ?? start, end))?.[1];
    const paths = argument === null ? null : literalPaths(argument.inner, constants);
    const body = source.slice(argument?.end ?? start, end);
    const offset = argument?.end ?? start;
    return {
      className: className ?? null,
      index: start,
      paths,
      routes: routesOf(body, constants).map((route) => ({ ...route, index: route.index + offset })),
    };
  });
}

function routesOf(body, constants) {
  const pattern = new RegExp(`@(${HTTP_DECORATORS.join("|")})\\(`, "gu");
  return [...body.matchAll(pattern)].map((match) => {
    const argument = balanced(body, match.index + match[0].length - 1);
    return {
      method: match[1].toUpperCase(),
      index: match.index,
      paths: argument === null ? null : literalPaths(argument.inner, constants),
    };
  });
}

/** Le module d'un fichier et les contrôleurs qu'il déclare. */
export function modulesOf(raw) {
  const source = blankComments(raw);
  return [...source.matchAll(/@Module\(/gu)].flatMap((match) => {
    const argument = balanced(source, match.index + "@Module".length);
    if (argument === null) return [];
    const className = /class\s+(\w+)/u.exec(source.slice(argument.end))?.[1] ?? null;
    const at = /\bcontrollers\s*:\s*\[/u.exec(argument.inner);
    if (at === null) return [{ className, controllers: [] }];
    const list = balanced(argument.inner, at.index + at[0].length - 1, "[", "]");
    const controllers = splitItems(list?.inner ?? "");
    return [{ className, controllers }];
  });
}

/**
 * Les listes nommées d'un fichier — `const X: readonly Type[] = [A, ...B]` —
 * qu'un module étale dans `controllers` (`...DOORSTEP_CONTROLLERS`).
 */
export function identifierLists(source) {
  const lists = new Map();
  for (const match of source.matchAll(/\bconst\s+(\w+)\s*(?::[^=]+)?=\s*\[/gu)) {
    const list = balanced(source, match.index + match[0].length - 1, "[", "]");
    const items = splitItems(list?.inner ?? "");
    if (items.every((item) => /^(\.\.\.)?\w+$/u.test(item))) lists.set(match[1], items);
  }
  return lists;
}

/** Les classes d'une liste de `controllers`, étalements résolus ; `null` si l'un ne l'est pas. */
export function expandItems(items, lists, seen = new Set()) {
  const names = [];
  for (const item of items) {
    const name = item.replace(/^\.\.\./u, "");
    if (!item.startsWith("...") && !lists.has(name)) {
      names.push(name);
      continue;
    }
    const nested = lists.get(name);
    if (nested === undefined || seen.has(name)) return null;
    const expanded = expandItems(nested, lists, new Set([...seen, name]));
    if (expanded === null) return null;
    names.push(...expanded);
  }
  return names;
}

function splitItems(text) {
  return text
    .replace(/\/\/[^\n]*/gu, "")
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Les préfixes que `RouterModule.register([...])` monte, module par module.
 *
 * Une entrée est un module nu (il prend le chemin du parent), ou
 * `{ path, module?, children? }`. Rend `null` si l'arbre n'est pas lisible.
 */
export function routerPrefixes(raw) {
  const source = blankComments(raw);
  const prefixes = [];
  for (const match of source.matchAll(/RouterModule\.register\(/gu)) {
    const argument = balanced(source, match.index + "RouterModule.register".length);
    const tree = argument === null ? null : parseValue(tokenize(argument.inner), { at: 0 });
    if (!Array.isArray(tree)) return null;
    if (!collectPrefixes(tree, "", prefixes)) return null;
  }
  return prefixes;
}

function collectPrefixes(entries, parent, prefixes) {
  for (const entry of entries) {
    if (typeof entry === "object" && entry !== null && "identifier" in entry) {
      prefixes.push({ module: entry.identifier, prefix: normalisePath(parent) });
      continue;
    }
    if (typeof entry !== "object" || entry === null || typeof entry.path !== "string") {
      return false;
    }
    const path = normalisePath(parent, entry.path);
    if (entry.module !== undefined) {
      if (!(typeof entry.module === "object" && "identifier" in entry.module)) return false;
      prefixes.push({ module: entry.module.identifier, prefix: path });
    }
    if (entry.children !== undefined) {
      if (!Array.isArray(entry.children)) return false;
      if (!collectPrefixes(entry.children, path, prefixes)) return false;
    }
  }
  return true;
}

function tokenize(text) {
  const tokens = [];
  const pattern = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"([^"]*)"|'([^']*)'|(\w+)|([[\]{}:,])|(\S)/gu;
  for (const match of text.matchAll(pattern)) {
    if (match[1] !== undefined || match[2] !== undefined) {
      tokens.push({ kind: "string", value: match[1] ?? match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: "word", value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: "punct", value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ kind: "other", value: match[5] });
    }
  }
  return tokens;
}

function parseValue(tokens, cursor) {
  const token = tokens[cursor.at];
  if (token === undefined) return undefined;
  cursor.at += 1;
  if (token.kind === "string") return token.value;
  if (token.kind === "word") return { identifier: token.value };
  if (token.kind === "punct" && token.value === "[") return parseList(tokens, cursor);
  if (token.kind === "punct" && token.value === "{") return parseObject(tokens, cursor);
  return undefined;
}

function parseList(tokens, cursor) {
  const items = [];
  while (cursor.at < tokens.length) {
    const token = tokens[cursor.at];
    if (token.value === "]") {
      cursor.at += 1;
      return items;
    }
    if (token.value === ",") {
      cursor.at += 1;
      continue;
    }
    const value = parseValue(tokens, cursor);
    if (value === undefined) return undefined;
    items.push(value);
  }
  return undefined;
}

function parseObject(tokens, cursor) {
  const object = {};
  while (cursor.at < tokens.length) {
    const token = tokens[cursor.at];
    if (token.value === "}") {
      cursor.at += 1;
      return object;
    }
    if (token.value === ",") {
      cursor.at += 1;
      continue;
    }
    if (token.kind !== "word" || tokens[cursor.at + 1]?.value !== ":") return undefined;
    cursor.at += 2;
    const value = parseValue(tokens, cursor);
    if (value === undefined) return undefined;
    object[token.value] = value;
  }
  return undefined;
}

/**
 * Les collisions d'une table de routes : même méthode, même chemin complet,
 * déclarées à deux endroits.
 *
 * @param {ReadonlyArray<{method: string, path: string, where: string}>} routes
 */
export function collisions(routes) {
  const byKey = new Map();
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    byKey.set(key, [...(byKey.get(key) ?? []), route]);
  }
  return [...byKey.entries()]
    .filter(([, found]) => new Set(found.map((route) => route.where)).size > 1)
    .map(([key, found]) => ({ key, routes: found }));
}
