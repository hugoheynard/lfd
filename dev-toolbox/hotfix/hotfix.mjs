#!/usr/bin/env node
/**
 * **Le hotfix** : mettre un correctif en production sans attendre la CI, puis
 * obliger à reprendre le sujet proprement dans `dev`.
 *
 *   pnpm tool hotfix start <sujet>        une branche qui part de la production
 *   pnpm tool hotfix deploy [cible…]      vérifie, demande confirmation, déploie
 *   pnpm tool hotfix status               ce qui reste à reprendre
 *   … check <ref>                         le contrôle, pour le hook et les workflows
 *
 * Un hotfix ouvert ne bloque jamais un autre hotfix ; il bloque la promotion
 * de `dev` vers `main` (décidé par Hugo le 2026-12-26). Le suivant part du
 * précédent : construit sur `main` seul, il l'effacerait de la production.
 *
 * `main` ne bouge pas : c'est le tag qui se déploie, et `dev` reste
 * promouvable en avance rapide. Mode d'emploi : documentation/ops/hotfix.md.
 */
import { spawnSync, execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { TAG_PREFIX, deployedHotfixes, explain, git, openHotfixes } from "./hotfix-debt.mjs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/u;
const BRANCH_PREFIX = "hotfix/";
const MIGRATIONS = "apps/lfd-api/prisma/migrations/";
const RUN_ATTEMPTS = 20;

/** Les cibles, dans l'ordre de déploiement : l'API avant ce qui l'appelle. */
export const TARGETS = [
  { name: "api", path: "apps/lfd-api/", workflow: "deploy_lfd_api.yml" },
  { name: "gateway", path: "gateway/", workflow: "deploy_lfd_gateway.yml" },
  {
    name: "backoffice",
    path: "apps/lfd-backoffice-frontend/",
    workflow: "deploy_lfd_backoffice.yml",
  },
  { name: "boutique", path: "apps/lfc-ecommerce-frontend/", workflow: "deploy_lfc_boutique.yml" },
];
const SHARED = ["packages/", "pnpm-workspace.yaml", "pnpm-lock.yaml"];

class Refusal extends Error {}

/** Les cibles nommées, sinon celles que le diff touche ; un paquet partagé les touche toutes. */
export function chooseTargets(changed, names) {
  const unknown = names.filter((name) => !TARGETS.some((target) => target.name === name));
  if (unknown.length > 0) {
    throw new Refusal(
      `cible inconnue : ${unknown.join(", ")}. Admises : ${TARGETS.map((t) => t.name).join(", ")}.`,
    );
  }
  if (names.length > 0) return TARGETS.filter((target) => names.includes(target.name));
  const shared = changed.some((file) => SHARED.some((path) => file.startsWith(path)));
  return TARGETS.filter((t) => shared || changed.some((file) => file.startsWith(t.path)));
}

function requireCleanTree() {
  if (git(["status", "--porcelain"]) !== "") {
    throw new Refusal("l'arbre porte des changements non commités. Les committer ou les remiser.");
  }
}

function fetchProduction() {
  git(["fetch", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
  git(["fetch", "--quiet", "origin", `+refs/tags/${TAG_PREFIX}*:refs/tags/${TAG_PREFIX}*`]);
}

export function isAncestor(older, newer, cwd = process.cwd()) {
  return spawnSync("git", ["merge-base", "--is-ancestor", older, newer], { cwd }).status === 0;
}

/** Ce qui sert en production : `main`, plus les hotfix qu'il n'a pas repris. */
function productionBases() {
  return ["origin/main", ...openHotfixes("origin/main").map((hotfix) => hotfix.sha)];
}

function start([slug]) {
  if (!SLUG.test(slug ?? "")) {
    throw new Refusal("usage : pnpm tool hotfix start <sujet-en-minuscules-avec-tirets>");
  }
  requireCleanTree();
  fetchProduction();
  if (deployedHotfixes().some((hotfix) => hotfix.slug === slug)) {
    throw new Refusal(`« ${slug} » a déjà servi. Prendre un autre nom.`);
  }
  const bases = productionBases();
  const base = bases.find((candidate) => bases.every((other) => isAncestor(other, candidate)));
  if (base === undefined) {
    throw new Refusal(
      `aucun commit ne porte à la fois main et tous les hotfix ouverts (${bases.slice(1).join(", ")}). ` +
        "Créer la branche à la main et les y fusionner.",
    );
  }
  git(["switch", "-c", `${BRANCH_PREFIX}${slug}`, base]);
  console.log(`Branche ${BRANCH_PREFIX}${slug}, partie de ce qui est en production (${base}).`);
  console.log("Corriger, committer, puis : pnpm tool hotfix deploy");
}

/** Ce qui rend un hotfix irrécupérable, ou effacerait de la production ce qu'elle sert. */
export function refusals({ changed, missingBases }) {
  const reasons = [];
  if (changed.length === 0) reasons.push("la branche ne change rien.");
  if (changed.some((file) => file.startsWith(MIGRATIONS))) {
    reasons.push("il porte une migration : elle ne s'annule pas. Passer par dev et sa CI.");
  }
  if (missingBases.length > 0) {
    reasons.push(
      `la branche ne contient pas ${missingBases.join(", ")}, qui est en production et ` +
        `disparaîtrait. Le fusionner d'abord : git merge ${missingBases[0]}`,
    );
  }
  return reasons;
}

async function confirm(slug) {
  if (!process.stdin.isTTY) {
    throw new Refusal("la mise en production se confirme au clavier, dans un terminal.");
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`Retaper « ${slug} » pour déployer en production : `);
  prompt.close();
  if (answer.trim() !== slug) throw new Refusal("confirmation différente, rien n'est parti.");
}

/** Le run que `gh workflow run` vient de créer : GitHub met quelques secondes à le montrer. */
async function findRun(workflow, sha, since) {
  for (let attempt = 0; attempt < RUN_ATTEMPTS; attempt += 1) {
    await sleep(3000);
    const runs = JSON.parse(
      execFileSync(
        "gh",
        `run list --workflow ${workflow} --commit ${sha} --event workflow_dispatch --limit 5 --json databaseId,createdAt`.split(
          " ",
        ),
        { encoding: "utf8" },
      ),
    );
    const run = runs.find((candidate) => Date.parse(candidate.createdAt) >= since);
    if (run !== undefined) return String(run.databaseId);
  }
  throw new Refusal(`${workflow} est lancé mais introuvable. Le suivre avec : gh run list`);
}

async function deployTarget(target, tag, sha) {
  console.log(`\n→ ${target.name} (${target.workflow})`);
  // Une minute de marge : l'horloge du poste n'est pas celle de GitHub.
  const since = Date.now() - 60_000;
  execFileSync("gh", ["workflow", "run", target.workflow, "--ref", tag], { stdio: "inherit" });
  const run = await findRun(target.workflow, sha, since);
  const watched = spawnSync("gh", ["run", "watch", run, "--exit-status", "--compact"], {
    stdio: "inherit",
  });
  if (watched.status !== 0) {
    throw new Refusal(
      `${target.name} n'est pas confirmé (gh run view ${run} --log-failed), les cibles suivantes ne sont pas parties.\n` +
        `  Relancer : gh workflow run ${target.workflow} --ref ${tag}\n` +
        `  Si RIEN n'est arrivé en production : git push --no-verify origin :refs/tags/${tag}`,
    );
  }
}

async function deploy(names) {
  const branch = git(["branch", "--show-current"]);
  const slug = branch.slice(BRANCH_PREFIX.length);
  if (!branch.startsWith(BRANCH_PREFIX) || !SLUG.test(slug)) {
    throw new Refusal(
      "se lance depuis une branche hotfix/<sujet> (pnpm tool hotfix start <sujet>).",
    );
  }
  requireCleanTree();
  fetchProduction();
  if (deployedHotfixes().some((hotfix) => hotfix.slug === slug)) {
    throw new Refusal(
      `« ${slug} » est déjà parti. Une suite est un nouveau hotfix : pnpm tool hotfix start ${slug}-suite`,
    );
  }
  const bases = productionBases();
  const base = bases.find((b) => bases.every((other) => isAncestor(other, b))) ?? "origin/main";
  const changed = git(["diff", "--name-only", `${base}...HEAD`])
    .split("\n")
    .filter(Boolean);
  const missingBases = bases.filter((candidate) => !isAncestor(candidate, "HEAD"));
  const reasons = refusals({ changed, missingBases });
  if (reasons.length > 0) throw new Refusal(reasons.join("\n  "));

  const targets = chooseTargets(changed, names);
  if (targets.length === 0) throw new Refusal("aucune application déployable n'est touchée.");

  console.log(`Hotfix « ${slug} » : ${changed.length} fichier(s)\n  ${changed.join("\n  ")}`);
  console.log(`Cibles, dans l'ordre : ${targets.map((target) => target.name).join(" → ")}`);
  console.log("SANS la CI : ni tests, ni portes. Seuls les contrôles du déploiement tournent.\n");
  await confirm(slug);

  const sha = git(["rev-parse", "HEAD"]);
  const tag = `${TAG_PREFIX}${slug}`;
  // Le tag AVANT le déploiement : une coupure entre les deux laisse une dette
  // de trop, jamais un correctif en production que personne ne réclame.
  // `--no-verify` : les portes du pre-push sont ce qu'un hotfix n'attend pas.
  git(["push", "--no-verify", "origin", `${sha}:refs/tags/${tag}`]);
  for (const target of targets) await deployTarget(target, tag, sha);

  console.log(
    `\n✓ « ${slug} » est en production. La promotion de dev est bloquée jusqu'à sa reprise.\n`,
  );
  console.log(explain([{ slug, sha, claimedWithoutTest: false }]));
}

function status() {
  git(["fetch", "--quiet", "origin", "+refs/heads/dev:refs/remotes/origin/dev"]);
  const open = openHotfixes("origin/dev");
  console.log(open.length === 0 ? "Aucun hotfix à reprendre." : explain(open));
}

function check([ref = "HEAD"]) {
  const open = openHotfixes(ref);
  if (open.length > 0) throw new Refusal(explain(open));
  console.log("  aucun hotfix à reprendre.");
}

const COMMANDS = { start, deploy, status, check };

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [name, ...args] = process.argv.slice(2);
  try {
    const command = COMMANDS[name];
    if (command === undefined) {
      throw new Refusal("usage : pnpm tool hotfix start <sujet> | deploy [cible…] | status");
    }
    await command(args);
  } catch (error) {
    console.error(`✖ ${error instanceof Refusal ? error.message : error.stderr || error.message}`);
    process.exitCode = 1;
  }
}
