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
 * Une écriture neuve tue la passe encore en cours (`LOCK`) : pendant une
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
 */
import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { commandOf, gatesTouchedBy, loadGates } from "./lib/catalogue.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 6_000;
const LOCK = join(tmpdir(), "lfd-claude-hook-gates.pid");

/** Les portes en cours : tuées avec la passe quand une écriture neuve la remplace. */
const children = new Set();
process.on("SIGTERM", () => {
  for (const child of children) child.kill("SIGKILL");
  process.exit(0);
});

/** Arrête la passe précédente, encore en cours, et prend sa place. */
function takeOver() {
  try {
    const previous = Number(readFileSync(LOCK, "utf8"));
    if (previous > 0 && previous !== process.pid) process.kill(previous, "SIGTERM");
  } catch {
    // pas de passe en cours, ou déjà finie
  }
  writeFileSync(LOCK, String(process.pid));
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

async function main() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const file = input.tool_input?.file_path ?? input.tool_response?.filePath;
  if (typeof file !== "string") return;
  const path = relative(ROOT, file);
  if (path.startsWith("..") || path.includes("node_modules/")) return;
  const gates = hookGates(path, loadGates(ROOT));
  if (gates.length === 0) return;
  takeOver();
  const results = await Promise.all(gates.map(run));
  if (readFileSync(LOCK, "utf8") !== String(process.pid)) return;
  rmSync(LOCK, { force: true });
  const red = results.filter((result) => !result.ok && !result.timedOut);
  if (red.length === 0) return;
  const report = red
    .map(
      (result) => `── ${result.gate.name} (pnpm gate ${result.gate.name})\n${result.output.trim()}`,
    )
    .join("\n\n");
  process.stderr.write(
    `${red.length} porte(s) rouge(s) après l'écriture de ${path} :\n\n` +
      (report.length > MAX_OUTPUT ? `${report.slice(0, MAX_OUTPUT)}\n… (tronqué)` : report),
  );
  process.exitCode = 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
