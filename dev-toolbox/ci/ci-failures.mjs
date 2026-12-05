#!/usr/bin/env node
/**
 * **Les derniers échecs de CI, et ce qui les a fait tomber** — pour se poser,
 * à chaque échec, la question qui a donné quatre portes le 2026-12-05 :
 * « quelle porte, ou quel test au pre-push, l'aurait vu avant le push ? ».
 *
 * Pour chacun des N derniers runs en échec (CI et déploiements, sans
 * Dependabot) : le job et l'étape tombés, puis les premières lignes qui disent
 * l'erreur dans le journal (`●` de jest, `✗` des portes, `Error`, `FAIL`…).
 * Lecture seule, par `gh`.
 *
 * Usage : `pnpm tool ci:failures [N]` (10 par défaut).
 */
import { execFileSync } from "node:child_process";

const DEFAULT_COUNT = 10;
const LINES_PER_RUN = 4;
const SIGNAL = /(●|✗ |✕|FAIL |Error:|error TS|Expected:|Received:|exit code [1-9])/u;
const ATTEMPTS = 3;

/** `gh`, relancé : l'API de GitHub coupe parfois la connexion en pleine liste. */
function gh(args) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return execFileSync("gh", args, {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
    }
  }
}

/** Les lignes d'un journal qui disent l'erreur, sans préfixe de job ni horodatage. */
export function signalLines(log, max = LINES_PER_RUN) {
  const seen = new Set();
  const lines = [];
  for (const raw of log.split("\n")) {
    const line = raw
      .replace(/^[^\t]*\t[^\t]*\t/u, "")
      .replace(/^\S*Z\s/u, "")
      .replace(/\u001b?\[[0-9;]*m/gu, "")
      .trim();
    if (!SIGNAL.test(line) || seen.has(line)) continue;
    seen.add(line);
    lines.push(line.length > 160 ? `${line.slice(0, 160)}…` : line);
    if (lines.length === max) break;
  }
  return lines;
}

function main() {
  const count = Number(process.argv[2] ?? DEFAULT_COUNT);
  const runs = JSON.parse(
    gh([
      "run",
      "list",
      "-s",
      "failure",
      "-L",
      String(count * 3),
      "--json",
      "databaseId,workflowName,createdAt,displayTitle",
    ]),
  )
    .filter((run) => !/Dependabot/u.test(run.workflowName))
    .slice(0, count);
  for (const run of runs) {
    console.log(
      `\n■ ${run.createdAt.slice(0, 16)}  ${run.workflowName}  ${run.displayTitle.slice(0, 70)}  (${run.databaseId})`,
    );
    let jobs = [];
    try {
      jobs = JSON.parse(gh(["run", "view", String(run.databaseId), "--json", "jobs"])).jobs;
    } catch {
      console.log("    (jobs illisibles : GitHub ne répond pas)");
    }
    for (const job of jobs.filter((candidate) => candidate.conclusion === "failure")) {
      const steps = job.steps
        .filter((step) => step.conclusion === "failure")
        .map((step) => step.name);
      if (job.name === "ci-gate") continue;
      console.log(`  ${job.name} › ${steps.join(", ")}`);
    }
    let log = "";
    try {
      log = gh(["run", "view", String(run.databaseId), "--log-failed"]);
    } catch {
      console.log("    (journal illisible)");
      continue;
    }
    for (const line of signalLines(log)) console.log(`    ${line}`);
  }
  console.log(
    "\nPour chacun : quelle porte, ou quel test au pre-push, l'aurait vu avant le push ?",
  );
}

if (process.argv[1] === new URL(import.meta.url).pathname) main();
