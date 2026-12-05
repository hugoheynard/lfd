/**
 * **Les imports d'un source, et où ils mènent** — la lecture partagée des
 * portes qui jugent un graphe d'imports (`context-boundaries`,
 * `production-subcontexts`, `pim-subcontexts`).
 *
 * Deux règles qu'une expression régulière recopiée par porte perdait :
 *
 * - un `import("./x.js")` dynamique franchit une frontière autant qu'un
 *   `import … from` : il est lu ici, avec les imports statiques, les
 *   `export … from` et les `import type` ;
 * - un chemin relatif se résout par `path.resolve` depuis le fichier, sous une
 *   racine donnée : `../../../production/day/x.js` qui remonte jusqu'à `src/`
 *   et redescend désigne `day/x.ts`, pas un fichier « hors de la racine ».
 */
import { posix } from "node:path";

const STATIC = /(?:^|\n)\s*((?:import|export)[\s\S]*?)from\s+["']([^"']+)["']/g;
const DYNAMIC = /(?<![\w.$])import\s*\(\s*["']([^"']+)["']\s*\)/g;

/**
 * Les imports d'un source, dans l'ordre du texte.
 *
 * @param {string} source le texte (les portes retirent les commentaires avant, si elles le veulent)
 * @param {{ dynamic?: boolean }} [options] `dynamic: false` ne lit que les imports statiques
 * @returns {{ specifier: string, clause: string, typeOnly: boolean, dynamic: boolean, index: number }[]}
 *   `index` : la position du premier caractère de l'import, pour la ligne
 */
export function importsIn(source, { dynamic = true } = {}) {
  const found = [];
  for (const match of source.matchAll(STATIC)) {
    found.push({
      specifier: match[2],
      clause: match[1],
      typeOnly: /^(?:import|export)\s+type\s/.test(match[1]),
      dynamic: false,
      index: match.index + match[0].search(/\S/),
    });
  }
  if (dynamic) {
    for (const match of source.matchAll(DYNAMIC)) {
      found.push({
        specifier: match[1],
        clause: "",
        typeOnly: false,
        dynamic: true,
        index: match.index,
      });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/**
 * La cible d'un import relatif, relative à `root` (séparateur `/`), ou `null`
 * si l'import n'est pas relatif ou sort de la racine.
 *
 * @param {string} fromPath le fichier importeur, relatif à `root`
 * @param {string} specifier ce que l'import écrit
 * @param {{ root?: string, extension?: string }} [options] `root` : la place réelle
 *   de la racine (`apps/lfd-api/src/production`), qu'un chemin qui remonte au-delà
 *   puis redescend retrouve ; `extension` remplace le `.js` final (`.ts`)
 */
export function resolveRelative(fromPath, specifier, { root = "", extension = ".js" } = {}) {
  if (!specifier.startsWith(".")) return null;
  const base = posix.resolve("/", root);
  const from = posix.resolve(base, fromPath.split("\\").join("/"));
  const target = posix.resolve(posix.dirname(from), specifier.replace(/\.js$/, extension));
  const rel = posix.relative(base, target);
  return rel === "" || rel.startsWith("..") ? null : rel;
}
