#!/usr/bin/env node
/**
 * Gate : **dans une surface admin à plusieurs ressources, une écriture ne se
 * contente pas d'une lecture**.
 *
 * `@AdminSurface("company_finance", "b2b_accounting")` exige
 * `<l'une>:<action du verbe>` — le mur reste au contrôleur, l'action reste au
 * verbe (`documentation/comptabilite/les-espaces-du-back-office.md`,
 * § « Le droit `company_finance` »). Mais une permission explicite (`@RequirePermission`,
 * `@RequireAnyPermission`) REMPLACE l'action déduite : sur un contrôleur en
 * bascule, la liste explicite s'écrit en entier, à la main, et la première
 * faute ouvrirait un `POST` à qui n'a que la lecture. Aucun test ne le verrait :
 * le refus manquant est un 200 de plus.
 *
 * La porte refuse donc, dans un contrôleur dont `@AdminSurface` nomme au moins
 * deux ressources, une méthode `@Post`/`@Put`/`@Patch`/`@Delete` dont une
 * permission explicite finit par `:read`. Elle est volontairement limitée aux
 * contrôleurs multi-ressource : ailleurs, un `POST` de recherche en `:read` est
 * l'exception documentée de `RequirePermission`.
 *
 * Usage : `pnpm gate admin-surface-write-not-read`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { flag } from "./lib/report.mjs";

const SCAN_ROOT = "apps/lfd-api/src";

const WRITE_VERB = /^@(Post|Put|Patch|Delete)\(/;
const EXPLICIT = /^@Require(Any)?Permission\(([\s\S]*)\)$/;
const SURFACE = /^@AdminSurface\(([\s\S]*)\)$/;
const QUOTED = /["']([^"']+)["']/g;

/** Les commentaires racontent des exemples : ils ne se décorent pas. */
function withoutComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
}

/** Les chaînes littérales d'une liste d'arguments. */
function literals(args) {
  return [...args.matchAll(QUOTED)].map((m) => m[1]);
}

/**
 * Les groupes de décorateurs d'un fichier, chacun avec la ligne de sa cible.
 * Un décorateur multi-ligne se lit jusqu'à ce que ses parenthèses se ferment.
 */
function decoratorGroups(source) {
  const lines = source.split("\n");
  const groups = [];
  let current = [];
  let open = null;
  let depth = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (open !== null) {
      open.text += ` ${line}`;
      depth += count(line, "(") - count(line, ")");
      if (depth <= 0) {
        current.push(open.text);
        open = null;
      }
      continue;
    }
    if (line.startsWith("@")) {
      depth = count(line, "(") - count(line, ")");
      if (depth > 0) open = { text: line };
      else current.push(line);
      continue;
    }
    if (line === "") continue;
    if (current.length > 0) {
      groups.push({ decorators: current, line: i + 1 });
      current = [];
    }
  }
  return groups;
}

function count(text, char) {
  return text.split(char).length - 1;
}

/**
 * Les fautes d'un fichier : `{ line, message }`. Pure, pour les tests.
 * Une classe ouvre son périmètre à son `@AdminSurface`, la suivante le ferme.
 */
export function findingsIn(source) {
  const found = [];
  let resources = [];
  for (const { decorators, line } of decoratorGroups(withoutComments(source))) {
    const surface = decorators.map((d) => SURFACE.exec(d)).find((m) => m !== null);
    if (surface !== undefined) {
      resources = literals(surface[1]);
      continue;
    }
    if (decorators.some((d) => d.startsWith("@Controller("))) {
      resources = [];
      continue;
    }
    if (resources.length < 2 || !decorators.some((d) => WRITE_VERB.test(d))) continue;
    const reads = decorators
      .map((d) => EXPLICIT.exec(d))
      .filter((m) => m !== null)
      .flatMap((m) => literals(m[2]))
      .filter((p) => p.endsWith(":read"));
    if (reads.length > 0) {
      found.push({
        line,
        message:
          `écriture ouverte en lecture (${reads.join(", ")}) dans une surface à ` +
          `plusieurs ressources (${resources.join(", ")}) — écrire la liste en \`:write\``,
      });
    }
  }
  return found;
}

function* controllers(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "__tests__") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* controllers(full);
    else if (entry.endsWith(".controller.ts")) yield full;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  let failures = 0;
  let scanned = 0;
  for (const file of controllers(join(root, SCAN_ROOT))) {
    scanned += 1;
    for (const { line, message } of findingsIn(readFileSync(file, "utf8"))) {
      if (failures === 0) console.error("\n✗ admin-surface-write-not-read\n");
      failures += 1;
      flag({ file: relative(root, file), line, message });
    }
  }
  if (failures > 0) {
    console.error(
      `\n  ${String(failures)} écriture(s) qu'une lecture suffit à ouvrir.\n` +
        "  Sur une surface en bascule, une permission explicite remplace l'action du verbe.\n",
    );
    process.exit(1);
  }
  console.log(
    `✓ admin-surface-write-not-read : ${String(scanned)} contrôleur(s) lus, ` +
      "aucune écriture ouverte en lecture sur une surface à plusieurs ressources.",
  );
}
