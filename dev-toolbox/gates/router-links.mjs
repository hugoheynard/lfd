#!/usr/bin/env node
/**
 * Gate : **un lien absolu mène quelque part.**
 *
 * Un `routerLink="/quelque-chose"` qui ne correspond à aucune route ne casse
 * rien à la compilation, rien au démarrage, rien aux tests : il casse au clic,
 * en `NG04002`, devant l'utilisateur. Le PIM en portait CINQ — survivants de sa
 * fusion dans le back-office, où ses routes sont passées de `/produits` à
 * `/pim/produits`. Personne ne les a vus pendant des mois.
 *
 * Ce qu'il vérifie : tout chemin **absolu et littéral** correspond à une route
 * déclarée — dans un `routerLink="/…"` de gabarit comme dans un
 * `router.navigate(["/…", …])` de composant.
 *
 * Les deux formes comptent. La première version ne lisait que les gabarits, et
 * la page produit restait inaccessible : sa navigation passait par
 * `navigate(["/produits", id])`, un lien mort de plus que le gate déclarait
 * sain. Un tableau dont seuls les premiers segments sont littéraux est vérifié
 * en PRÉFIXE — le reste est un paramètre, et un gate n'a pas à le deviner.
 *
 * Restent hors de portée : les liens relatifs et les chemins entièrement
 * calculés. C'est assumé — les résoudre demanderait d'exécuter l'application.
 *
 * Usage : `pnpm gate router-links` (branché en CI).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();

/**
 * Les apps Angular à vérifier. Un seul dossier suffit : l'arbre de routes est
 * lu dans **tous** les `*.routes.ts` qu'il contient, pas seulement
 * `app.routes.ts`.
 *
 * Ça compte : le back-office a éclaté son arbre en fragments de section
 * (`pim/pim.routes.ts`, `commercial/commercial.routes.ts`…) et le gate, qui ne
 * lisait que le fichier d'assemblage, a déclaré morts vingt-et-un liens
 * parfaitement valides. Chaque fragment déclare des chemins de premier niveau
 * complets, donc l'union des fichiers redonne l'arbre — sauf un fragment chargé
 * à la demande (`loadChildren: () => import('./x')…`), dont les chemins sont
 * relatifs à la route qui le charge : ce préfixe lui est ajouté.
 */
const APPS = [
  { name: "lfd-backoffice-frontend", root: "apps/lfd-backoffice-frontend/src/app" },
  { name: "lfc-ecommerce-frontend", root: "apps/lfc-ecommerce-frontend/src/app" },
  { name: "folie-event-public-frontend", root: "apps/folie-event-public-frontend/src/app" },
];

/**
 * Les chemins complets déclarés par un arbre de routes.
 *
 * Lecture par **objets**, pas par indentation : une route est un `{ … }`, et
 * son chemin complet est la suite des `path:` des accolades qui l'entourent.
 * Une règle qui dépendrait du formatage se tairait le jour où il change.
 */
function declaredPaths(source, prefix = "") {
  const paths = new Set();
  const lazy = [];
  const stack = prefix === "" ? [] : [prefix];
  const fullPath = () => stack.filter((part) => part !== undefined && part !== "").join("/");
  const tokens = source.matchAll(
    /path:\s*'([^']*)'|loadChildren:\s*\(\)\s*=>\s*import\(\s*'([^']+)'\s*\)|[{}]/g,
  );
  for (const token of tokens) {
    const [text, path, imported] = token;
    if (path !== undefined) {
      if (stack.length > (prefix === "" ? 0 : 1)) {
        stack[stack.length - 1] = path;
      }
      continue;
    }
    if (imported !== undefined) {
      lazy.push({ from: imported, prefix: fullPath() });
      continue;
    }
    if (text === "{") {
      stack.push(undefined);
      continue;
    }
    // Une accolade fermante clôt une route : son chemin complet est connu.
    const full = fullPath();
    if (full !== "" && !full.includes("**")) {
      paths.add(`/${full}`);
    }
    stack.pop();
  }
  return { paths, lazy };
}

/**
 * Un chemin correspond à une route déclarée.
 *
 * `exact` faux = on ne vérifie qu'un PRÉFIXE : les segments suivants sont des
 * paramètres que l'appelant calcule.
 */
function matches(link, declared, exact = true) {
  const wanted = link.split("/").filter((s) => s !== "");
  // La racine existe toujours : c'est le `path: ''` de l'arbre, avec ou sans
  // redirection. Elle n'a pas de segment, donc rien à rapprocher.
  if (wanted.length === 0) {
    return true;
  }
  for (const path of declared) {
    const parts = path.split("/").filter((s) => s !== "");
    if (exact ? parts.length !== wanted.length : parts.length < wanted.length) {
      continue;
    }
    // Un segment de route paramétré (`:id`) accepte n'importe quelle valeur.
    const head = parts.slice(0, wanted.length);
    if (head.every((part, i) => part.startsWith(":") || part === wanted[i])) {
      return true;
    }
  }
  return false;
}

/**
 * Les segments LITTÉRAUX de tête d'un `navigate([...])`.
 *
 * `exact` n'est vrai que si TOUS les segments sont littéraux : sinon la suite
 * est un paramètre, et seul le préfixe est vérifiable. Rend `null` quand le
 * premier segment est calculé — il n'y a alors rien à dire.
 */
function literalPrefix(args) {
  const parts = args.split(",").map((part) => part.trim());
  const literals = [];
  for (const part of parts) {
    const literal = /^['"`]([^'"`]*)['"`]$/.exec(part);
    if (literal === null) {
      break;
    }
    literals.push(literal[1]);
  }
  if (literals.length === 0 || !literals[0].startsWith("/")) {
    return null;
  }
  return {
    path: literals.join("/"),
    exact: literals.length === parts.filter((p) => p !== "").length,
  };
}

function* walk(dir, suffix) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry !== "node_modules" && entry !== "dist") {
        yield* walk(path, suffix);
      }
    } else if (path.endsWith(suffix)) {
      yield path;
    }
  }
}

let broken = 0;
let checked = 0;

for (const app of APPS) {
  const root = join(ROOT, app.root);
  const declared = new Set();
  const files = [...walk(root, ".routes.ts")];
  const prefixes = new Map();
  for (const file of files) {
    for (const { from, prefix } of declaredPaths(readFileSync(file, "utf8")).lazy) {
      prefixes.set(normalize(join(dirname(file), `${from}.ts`)), prefix);
    }
  }
  for (const file of files) {
    const { paths } = declaredPaths(readFileSync(file, "utf8"), prefixes.get(file) ?? "");
    for (const path of paths) {
      declared.add(path);
    }
  }
  if (declared.size === 0) {
    console.error(`${FAIL} ${app.name} : aucune route lue — le gate ne sait plus lire l'arbre.`);
    process.exit(1);
  }
  for (const file of walk(root, ".html")) {
    const source = readFileSync(file, "utf8");
    for (const found of source.matchAll(/\srouterLink="(\/[^"]*)"/g)) {
      const link = found[1];
      checked += 1;
      // La partie chemin seule : un fragment ou une query ne se route pas.
      const path = link.split(/[?#]/)[0];
      if (!matches(path, declared)) {
        broken += 1;
        flag({
          file,
          line: lineAt(source, found.index + 1),
          message: `routerLink="${link}" ne mène à aucune route`,
        });
      }
    }
  }

  for (const file of walk(root, ".ts")) {
    const source = readFileSync(file, "utf8");
    for (const call of source.matchAll(/navigate\(\s*\[([^\]]*)\]/g)) {
      const target = literalPrefix(call[1]);
      if (target === null) {
        continue; // premier segment calculé : rien à vérifier.
      }
      checked += 1;
      if (!matches(target.path, declared, target.exact)) {
        broken += 1;
        flag({
          file,
          line: lineAt(source, call.index),
          message: `navigate(["${target.path}"…]) ne mène à aucune route`,
        });
      }
    }
  }
}

if (broken > 0) {
  console.error(`\n${FAIL} ${broken} lien(s) mort(s) sur ${checked} liens absolus.`);
  process.exit(1);
}
console.log(`${OK} router-links : les ${checked} liens absolus mènent tous à une route.`);
