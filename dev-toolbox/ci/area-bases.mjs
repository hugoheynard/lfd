#!/usr/bin/env node
/**
 * **Une base par DOMAINE : le dernier commit où l'API, un front, la passerelle…
 * était prouvé**, même si un autre domaine était rouge dans le même run
 * (`documentation/ci-cd/plan-ci-garde-le-vert.md`).
 *
 * Un domaine est prouvé à un commit quand le run de ce commit est entièrement
 * vert, ou quand TOUS ses jobs y sont en `success`. `skipped` ne prouve rien
 * dans un run qui n'est pas entièrement vert : un job hors périmètre et un job
 * sauté par une annulation portent le même mot. Un éclat manquant suffit à
 * retirer la preuve.
 *
 * Les jobs de chaque domaine se LISENT dans `ci.yml` (leur `if:` nomme le
 * domaine) : une table recopiée se périmerait au premier job ajouté.
 *
 * ⚠️ Ce script OBSERVE : il affiche ce qui serait sauté et ne décide de rien.
 * Le périmètre reste celui de `last-green-base.mjs` et `affected.mjs`. Dans le
 * doute, il rend une base vide — tout se lancerait.
 *
 * Usage : `node dev-toolbox/ci/area-bases.mjs <owner/repo> <branche>` — écrit
 * `would_skip=api,packages` sur la sortie standard, le détail sur l'erreur
 * standard. `GH_TOKEN` doit être posé en CI.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { decide } from "./affected.mjs";
import { chooseBase } from "./last-green-base.mjs";

const CI_WORKFLOW = new URL("../../.github/workflows/ci.yml", import.meta.url);

/** Combien de runs terminés on lit au plus, verts ou non. */
const RUNS_READ = 50;

/**
 * Les noms de jobs de chaque domaine, éclats dépliés, lus dans `ci.yml`.
 *
 * @param {string} workflow le texte de `ci.yml`
 * @returns {Record<string, string[]>}
 */
export function jobsByArea(workflow) {
  const jobs = {};
  const text = workflow.slice(workflow.search(/^jobs:$/mu));
  for (const block of text.split(/^(?= {2}[\w-]+:\s*$)/mu).slice(1)) {
    const area = /^ {4}if: needs\.changes\.outputs\.(\w+) == 'true'$/mu.exec(block)?.[1];
    if (area === undefined) {
      if (/^ {4}if:.*needs\.changes\.outputs/mu.test(block)) {
        throw new Error(`condition de périmètre illisible : ${block.split("\n")[0].trim()}`);
      }
      continue;
    }
    const name = /^ {4}name: (.+)$/mu.exec(block)?.[1];
    if (name === undefined) {
      throw new Error(`job sans nom : ${block.split("\n")[0].trim()}`);
    }
    (jobs[area] ??= []).push(...expandShards(name, block));
  }
  return jobs;
}

function expandShards(name, block) {
  const shards = /^ {8}shard: \[([^\]]+)\]$/mu.exec(block)?.[1];
  const names =
    shards === undefined
      ? [name]
      : shards.split(",").map((shard) => name.replace("${{ matrix.shard }}", shard.trim()));
  if (names.some((expanded) => expanded.includes("${{")) || new Set(names).size !== names.length) {
    throw new Error(`nom de job illisible : ${name}`);
  }
  return names;
}

/**
 * Ce run prouve-t-il le domaine ?
 *
 * @param {{conclusion: string | null, jobs: readonly {name: string, conclusion: string | null}[]}} run
 * @param {readonly string[]} expected les noms de tous les jobs du domaine
 */
export function provesArea(run, expected) {
  if (run.conclusion === "success") {
    return true;
  }
  return (
    expected.length > 0 &&
    expected.every((name) => {
      const found = run.jobs.filter((job) => job.name === name);
      return found.length > 0 && found.every((job) => job.conclusion === "success");
    })
  );
}

/**
 * La base de chaque domaine : le run le plus récent qui le prouve et dont le
 * commit est un ancêtre strict de HEAD, ou "" (⇒ le domaine se lance).
 */
export function areaBases(runs, expectedByArea, head, isAncestor) {
  return Object.fromEntries(
    Object.entries(expectedByArea).map(([area, expected]) => [
      area,
      chooseBase(
        runs.filter((run) => provesArea(run, expected)).map((run) => run.sha),
        head,
        isAncestor,
      ),
    ]),
  );
}

/**
 * Les domaines que la règle sauterait. `decideFrom(base)` rend le périmètre
 * vu depuis cette base ; un domaine qu'il ne connaît pas se lance.
 */
export function skippableAreas(bases, decideFrom) {
  return Object.entries(bases)
    .filter(([area, base]) => base !== "" && decideFrom(base)[area] === false)
    .map(([area]) => area);
}

function gh(path, query) {
  return JSON.parse(
    execFileSync("gh", ["api", path, "--jq", query], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024,
    }),
  );
}

/** Les runs terminés, récents d'abord ; les jobs ne se lisent que s'il le faut. */
function finishedRuns(repo, branch, isAncestor) {
  const listed = gh(
    `repos/${repo}/actions/workflows/ci.yml/runs?branch=${branch}&status=completed&event=push&per_page=${RUNS_READ}`,
    "[.workflow_runs[] | {id, sha: .head_sha, conclusion}]",
  ).filter((run) => isAncestor(run.sha));
  const green = listed.findIndex((run) => run.conclusion === "success");
  // Au-delà du premier run entièrement vert, rien de plus ancien ne sert.
  const useful = green === -1 ? listed : listed.slice(0, green + 1);
  return useful.map((run) => ({
    ...run,
    jobs:
      run.conclusion === "success"
        ? []
        : gh(
            `repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`,
            "[.jobs[] | {name, conclusion}]",
          ),
  }));
}

function git(...args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

function main(repo, branch) {
  const head = git("rev-parse", "HEAD");
  const isAncestor = (sha) => {
    try {
      git("merge-base", "--is-ancestor", sha, "HEAD");
      return sha !== head;
    } catch {
      return false;
    }
  };
  const expected = jobsByArea(readFileSync(CI_WORKFLOW, "utf8"));
  const bases = areaBases(finishedRuns(repo, branch, isAncestor), expected, head, isAncestor);
  const memo = new Map();
  const skipped = skippableAreas(bases, (base) => {
    if (!memo.has(base)) {
      memo.set(base, decide(base).areas);
    }
    return memo.get(base);
  });
  for (const [area, base] of Object.entries(bases)) {
    const verdict = skipped.includes(area) ? "→ serait sauté" : "→ se lancerait";
    console.error(`  ${area.padEnd(15)} base ${base.slice(0, 10) || "aucune"}  ${verdict}`);
  }
  return skipped;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let skipped = [];
  try {
    skipped = main(process.argv[2], process.argv[3]);
  } catch (error) {
    console.error(`Base par domaine illisible, tout se lancerait : ${error.message}`);
  }
  console.log(`would_skip=${skipped.join(",")}`);
}
