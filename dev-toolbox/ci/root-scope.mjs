/**
 * Un fichier de la RACINE du dépôt peut-il changer le résultat d'un job de
 * périmètre (API, fronts, passerelle, route-planner, Factur-X) ?
 *
 * Turbo rattache au paquet racine `//` tout ce qui n'appartient à aucun
 * paquet, et `affected.mjs` lance alors TOUT. C'est la règle de sûreté, mais
 * appliquée à la consigne de l'assistant ou à une porte, elle relançait les
 * vingt éclats e2e pour un fichier qu'aucun d'eux ne lit.
 *
 * Ce module dit le contraire de la règle par défaut : il NOMME ce qui est
 * inerte, et tout fichier de racine qu'il ne nomme pas relance tout. Un
 * fichier neuf à la racine est donc présumé dangereux, jamais oublié.
 *
 * Ce qui est inerte, et pourquoi :
 * - `documentation/`, `*.md` de la racine, `.claude/`, `.run/`, `.githooks/`,
 *   `livrables-direction/` : lus par des humains, l'IDE, l'assistant ou le
 *   poste local — aucun job de périmètre ne les ouvre.
 * - `lint/` et `dev-toolbox/` hors `dev-toolbox/ci/` : les portes et leurs
 *   tests tournent dans le job `gates`, qui ne dépend pas du périmètre et
 *   tourne à chaque push. Aucune app ne les importe ; les scripts `dev`,
 *   `verify:facturx-pdf` et `test:e2e:orders` de `package.json` les appellent,
 *   mais la CI ne lance aucun de ces trois (vérifié le 2026-12-06).
 * - `dev-toolbox/ci/ci-failures.mjs` et `e2e-durations-from-ci.mjs` : des
 *   outils de `pnpm tool`, qu'aucun workflow n'appelle (vérifié le 2026-12-06).
 *   `migration-drift.mjs`, lui, relance tout : la porte `schema-drift`
 *   l'importe et tourne dans le job e2e.
 * - `pnpm-lock.yaml` : turbo le lit lui-même et rattache chaque dépendance
 *   changée aux paquets qui l'installent (ajouter `pg` à l'API désigne l'API et
 *   la boutique, pas les huit autres — vérifié le 2026-12-06, turbo 2.10.5) ;
 *   un lockfile illisible, il désigne tout. Le catalogue (`pnpm-workspace.yaml`)
 *   et `package.json` racine relancent toujours tout.
 * - `.github/workflows/` autres que `ci.yml` : déploiements et sondes, qu'un
 *   job de `ci.yml` n'exécute pas.
 *
 * Ce qui relance tout : le reste de `dev-toolbox/ci/` (les jobs l’exécutent),
 * `ci.yml`, `.github/actions/`, le catalogue, les tsconfig,
 * Prettier, `turbo.json`, `package.json`, `docker-compose.dev.yml` — et tout
 * le reste.
 */

/** Les dossiers des paquets du workspace (`pnpm-workspace.yaml`). */
const PACKAGE_ROOTS = [/^apps\/[^/]+\//u, /^packages\/[^/]+\//u, /^gateway\//u];

const INERT_ROOT = [
  /^documentation\//u,
  /^[^/]+\.md$/u,
  /^\.claude\//u,
  /^\.run\//u,
  /^\.githooks\//u,
  /^livrables-direction\//u,
  /^lint\//u,
  /^dev-toolbox\/(?!ci\/)/u,
  /^\.github\/workflows\/(?!ci\.yml$)/u,
  // Turbo rattache lui-même chaque dépendance changée à ses paquets.
  /^pnpm-lock\.yaml$/u,
  // Outils lancés à la main (`pnpm tool`), testés dans `gates`.
  /^dev-toolbox\/ci\/(ci-failures|e2e-durations-from-ci)\.mjs$/u,
];

/**
 * Vrai quand le fichier, hors de tout paquet, peut changer le résultat d'un
 * job de périmètre — et doit donc relancer tout.
 */
export function rootFileRelaunchesAll(file) {
  if (PACKAGE_ROOTS.some((root) => root.test(file))) {
    return false;
  }
  return !INERT_ROOT.some((inert) => inert.test(file));
}
