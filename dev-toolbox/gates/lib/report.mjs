/**
 * La sortie commune des portes : un même format pour dire OÙ une règle est
 * enfreinte, et, en CI, une annotation GitHub posée sur la ligne fautive.
 *
 * Le lanceur (`lint/run.mjs`) ajoute déjà sous toute porte rouge la règle,
 * la doc et la commande pour la relancer : une porte n'a donc à dire que
 * l'endroit et le cas. Le format d'un endroit est `chemin:ligne` (ou
 * `chemin:ligne:colonne`), relatif à la racine — celui que WebStorm, VS Code
 * et le terminal rendent cliquable.
 *
 * ```js
 * import { FAIL, OK, located, flag } from "./lib/report.mjs";
 * console.error(`\n${FAIL} price-door\n`);
 * flag({ file, line, message: "importe un rouage du prix" });
 * console.log(`${OK} price-door : …`);
 * ```
 */
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** Le symbole d'une porte rouge. Un seul, pour qu'une sortie se filtre. */
export const FAIL = "✗";
/** Le symbole d'une porte verte. */
export const OK = "✓";

/** Un chemin relatif à la racine, qu'on lui donne un chemin absolu ou déjà relatif. */
export function rootRelative(file) {
  return file.startsWith("/") ? relative(ROOT, file) : file;
}

/** `chemin:ligne[:colonne]`, ou le chemin seul quand la ligne est inconnue. */
export function located(file, line, column) {
  const path = rootRelative(file);
  if (line === undefined || line === null) return path;
  return column === undefined
    ? `${path}:${String(line)}`
    : `${path}:${String(line)}:${String(column)}`;
}

/** Le numéro de ligne (à partir de 1) d'une position dans un texte. */
export function lineAt(text, index) {
  const starts = lineStarts(text);
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= index) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/**
 * Les débuts de ligne du dernier texte lu. Une porte demande la ligne de
 * chaque occurrence d'un même fichier : recompter depuis le début à chaque
 * appel rendait le coût quadratique (typical-buyer passait de 2 s à 72 s).
 */
let cached = { text: "", starts: [0] };
function lineStarts(text) {
  if (cached.text === text) return cached.starts;
  const starts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  cached = { text, starts };
  return starts;
}

function escapeData(text) {
  return String(text).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProperty(text) {
  return escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

/** L'annotation GitHub d'un endroit fautif (pure, pour les tests). */
export function annotation({ file, line, message }) {
  const where = [`file=${escapeProperty(rootRelative(file))}`];
  if (line !== undefined && line !== null) where.push(`line=${String(line)}`);
  return `::error ${where.join(",")}::${escapeData(message)}`;
}

/**
 * Écrit un endroit fautif — `  chemin:ligne  message` sur stderr — et, en
 * CI, l'annotation qui le pose sur la ligne dans la PR.
 */
export function flag({ file, line, column, message }, env = process.env) {
  console.error(`  ${located(file, line, column)}  ${message}`);
  if (env["GITHUB_ACTIONS"] === "true") console.log(annotation({ file, line, message }));
}
