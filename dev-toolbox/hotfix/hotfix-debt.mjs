/**
 * **La dette d'un hotfix** : ce qui est parti en production sans CI et n'a pas
 * encore été repris proprement dans `dev`.
 *
 * Elle vit dans un tag `hotfix-prod/<sujet>` sur `origin`, posé au moment du
 * déploiement : partagée par tous les postes et lisible par GitHub Actions,
 * sans fichier à tenir. Elle s'éteint par un commit qui porte la ligne
 * `Hotfix-Repris: <sujet>` ET modifie un test.
 *
 * Fusionner ou recopier le hotfix dans `dev` ne l'éteint donc pas : c'est la
 * reprise qui est demandée, pas le report.
 */
import { execFileSync } from "node:child_process";

export const TAG_PREFIX = "hotfix-prod/";
export const TRAILER = "Hotfix-Repris";
const TEST_FILE = /(^|\/)__tests__\/|\.(spec|test|e2e-spec)\.[cm]?[jt]sx?$/u;

export function git(args, cwd = process.cwd()) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Les sujets déployés en hotfix, lus sur `origin` : un tag local périmé ne compte pas. */
export function deployedHotfixes(cwd) {
  return git(["ls-remote", "--refs", "--tags", "origin", `refs/tags/${TAG_PREFIX}*`], cwd)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, ref] = line.split("\t");
      return { slug: ref.slice(`refs/tags/${TAG_PREFIX}`.length), sha };
    });
}

/** Les commits de l'historique de `ref` qui déclarent reprendre `slug`. */
function claims(slug, ref, cwd) {
  const wanted = `${TRAILER}: ${slug}`;
  return git(["log", "--format=%H", "--fixed-strings", `--grep=${wanted}`, ref], cwd)
    .split("\n")
    .filter(Boolean)
    .filter((sha) =>
      git(["show", "-s", "--format=%B", sha], cwd)
        .split("\n")
        .some((line) => line.trim() === wanted),
    );
}

function touchesTest(sha, cwd) {
  return git(["diff-tree", "--no-commit-id", "--name-only", "--diff-filter=AMR", "-r", sha], cwd)
    .split("\n")
    .some((file) => TEST_FILE.test(file));
}

/**
 * Les hotfix que `ref` n'a pas repris. `claimedWithoutTest` distingue « rien
 * n'est fait » de « la ligne y est, mais aucun test » : le geste de sortie
 * n'est pas le même.
 */
export function openHotfixes(ref, cwd) {
  return deployedHotfixes(cwd).flatMap((hotfix) => {
    const found = claims(hotfix.slug, ref, cwd);
    if (found.some((sha) => touchesTest(sha, cwd))) return [];
    return [{ ...hotfix, claimedWithoutTest: found.length > 0 }];
  });
}

/** Le refus, avec le geste de sortie. */
export function explain(open) {
  return [
    `${open.length} hotfix en production à reprendre proprement dans dev :`,
    ...open.map(
      ({ slug, sha, claimedWithoutTest }) =>
        `  • ${slug} (${sha.slice(0, 8)})${claimedWithoutTest ? " — un commit le dit repris, mais ne modifie aucun test" : ""}`,
    ),
    "",
    "  Promouvoir maintenant effacerait le correctif de la production, ou le garderait sans test.",
    `  Voir ce qui est parti : git fetch origin tag ${TAG_PREFIX}${open[0].slug} && git show ${TAG_PREFIX}${open[0].slug}`,
    "  Reprendre le sujet dans dev, avec un test qui échouait avant, dans un commit",
    "  dont le message porte la ligne :",
    `    ${TRAILER}: ${open[0].slug}`,
  ].join("\n");
}
