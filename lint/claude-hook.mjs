#!/usr/bin/env node
/**
 * **Les portes, juste après une écriture de Claude.** Branché en hook
 * `PostToolUse` sur `Edit|Write|MultiEdit` dans `.claude/settings.json`.
 *
 * Il lit sur l'entrée standard le JSON que Claude Code passe au hook, en tire
 * le fichier écrit, et lance les portes qui le lisent (`gatesTouchedBy`, la
 * règle de `pnpm lint:watch`), en parallèle. Le hook est asynchrone
 * (`asyncRewake`) : l'écriture n'attend pas — un fichier du backend concerne
 * une soixantaine de portes, une vingtaine de secondes. Une porte rouge sort
 * en code 2 et sa sortie réveille Claude, qui la lit avant de continuer : une
 * faute qui ne se voyait qu'en CI se voit à l'écriture.
 *
 * Une écriture neuve tue la passe encore en cours (son pid, par session) : pendant une
 * série d'éditions, seule la dernière va au bout.
 *
 * Ce qu'il écarte, pour rester sous quelques secondes :
 * - les portes qui lisent tout le dépôt (`watch: ["**"]`) : elles concernent
 *   chaque fichier et restent au pre-push ;
 * - celles qui demandent une base (`database: true`) ;
 * - celles qui sont une commande et pas un script (`spec-types`, un `tsc`).
 *
 * Il se tait quand tout est vert. Une porte qui dépasse `TIMEOUT_MS` n'est
 * pas comptée rouge.
 *
 * **`--stop`** : branché en hook `Stop`. Avant que Claude rende la main, il
 * attend la passe encore en cours, puis relit le verdict de la dernière : une
 * porte rouge empêche de conclure (code 2), une seule fois par verdict — à la
 * seconde tentative (`stop_hook_active`), et aux fins de tour suivantes tant
 * qu'aucune écriture neuve n'a relancé les portes, Claude peut rendre la main
 * en disant pourquoi il laisse le rouge. Passe et verdict sont rangés par session : deux
 * sessions dans le même dépôt ne s'annulent pas.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { commandOf, gatesTouchedBy, loadGates } from "./lib/catalogue.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 6_000;
const STOP_WAIT_MS = 90_000;

/** La passe en cours (pid) et le verdict de la dernière, pour une session. */
function filesOf(session) {
  const key = String(session ?? "sans-session").replace(/[^\w-]/gu, "");
  const base = join(tmpdir(), `lfd-claude-gates-${key}`);
  return { lock: `${base}.pid`, verdict: `${base}.json` };
}

/** Les portes en cours : tuées avec la passe quand une écriture neuve la remplace. */
const children = new Set();
process.on("SIGTERM", () => {
  for (const child of children) child.kill("SIGKILL");
  process.exit(0);
});

/** Arrête la passe précédente, encore en cours, et prend sa place. */
function takeOver(lock) {
  try {
    const previous = Number(readFileSync(lock, "utf8"));
    if (previous > 0 && previous !== process.pid) process.kill(previous, "SIGTERM");
  } catch {
    // pas de passe en cours, ou déjà finie
  }
  writeFileSync(lock, String(process.pid));
}

/** Les portes que l'écriture d'un chemin (relatif à la racine) concerne. */
export function hookGates(path, gates) {
  const eligible = gates.filter(
    (gate) => gate.script !== undefined && gate.database !== true && !gate.watch.includes("**"),
  );
  return gatesTouchedBy([path], eligible);
}

function run(gate) {
  return new Promise((resolve) => {
    const [program, ...args] = commandOf(gate);
    const child = spawn(program, args, { cwd: ROOT });
    children.add(child);
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ gate, ok: code === 0, timedOut: signal === "SIGKILL", output });
    });
    child.on("error", () => resolve({ gate, ok: false, timedOut: false, output: "" }));
  });
}

async function afterWrite(input) {
  const { lock, verdict } = filesOf(input.session_id);
  const file = input.tool_input?.file_path ?? input.tool_response?.filePath;
  if (typeof file !== "string") return;
  const path = relative(ROOT, file);
  if (path.startsWith("..") || path.includes("node_modules/")) return;
  const gates = hookGates(path, loadGates(ROOT));
  if (gates.length === 0) return;
  takeOver(lock);
  rmSync(verdict, { force: true });
  const results = await Promise.all(gates.map(run));
  if (readFileSync(lock, "utf8") !== String(process.pid)) return;
  const red = results.filter((result) => !result.ok && !result.timedOut);
  if (red.length === 0) {
    writeFileSync(verdict, JSON.stringify({ path, ok: true }));
    rmSync(lock, { force: true });
    return;
  }
  const report = red
    .map(
      (result) => `── ${result.gate.name} (pnpm gate ${result.gate.name})\n${result.output.trim()}`,
    )
    .join("\n\n");
  const text =
    `${red.length} porte(s) rouge(s) après l'écriture de ${path} :\n\n` +
    (report.length > MAX_OUTPUT ? `${report.slice(0, MAX_OUTPUT)}\n… (tronqué)` : report);
  writeFileSync(verdict, JSON.stringify({ path, ok: false, text }));
  rmSync(lock, { force: true });
  process.stderr.write(text);
  process.exitCode = 2;
}

/** Vrai si le processus de ce pid tourne encore. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Le hook `Stop` : attendre la passe en cours, puis refuser de conclure sur du rouge. */
async function beforeStop(input) {
  if (input.stop_hook_active === true) return;
  const { lock, verdict } = filesOf(input.session_id);
  const deadline = Date.now() + STOP_WAIT_MS;
  while (existsSync(lock) && Date.now() < deadline) {
    const pid = Number(readFileSync(lock, "utf8"));
    if (!(pid > 0) || !alive(pid)) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!existsSync(verdict)) return;
  const last = JSON.parse(readFileSync(verdict, "utf8"));
  if (last.ok || last.shownAtStop === true) return;
  // Présenté une fois : une fin de tour suivante ne le ressert pas. Seule une
  // passe neuve, sur une écriture neuve, rouvre le verdict.
  writeFileSync(verdict, JSON.stringify({ ...last, shownAtStop: true }));
  process.stderr.write(
    `Les portes de la dernière écriture sont rouges — corriger avant de conclure, ou dire pourquoi on les laisse.\n\n${last.text}`,
  );
  process.exitCode = 2;
}

async function main() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  if (process.argv.includes("--stop")) await beforeStop(input);
  else await afterWrite(input);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
