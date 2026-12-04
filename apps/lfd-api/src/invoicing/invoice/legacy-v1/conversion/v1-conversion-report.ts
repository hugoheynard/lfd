import type { V1PieceOutcome } from "./v1-piece-proof.js";

/**
 * **Le rapport de `invoicing:convert-v1 --dry-run`** : une ligne par pièce,
 * puis le compte par niveau de preuve. Une seule pièce non prouvée et la
 * conversion ne convertirait rien (`le-bloc-invoicing.md`, § 5.1).
 */
export function conversionReport(outcomes: readonly V1PieceOutcome[], dryRun: boolean): string {
  const lines = outcomes.map(outcomeLine);
  const count = (level: V1PieceOutcome["level"]): number =>
    outcomes.filter((outcome) => outcome.level === level).length;
  const unproven = count("non_prouvee");
  return [
    `Pièces v1 relues : ${String(outcomes.length)}${dryRun ? " (à blanc, rien n'est écrit)" : ""}`,
    ...lines,
    `Prouvées par l'empreinte : ${String(count("sha"))} · par le contenu : ${String(count("contenu"))} · sans document : ${String(count("sans_document"))} · non prouvées : ${String(unproven)}`,
    unproven === 0
      ? "Zéro différence."
      : "Au moins une pièce n'est pas prouvée : aucune ne serait convertie.",
  ].join("\n");
}

function outcomeLine(outcome: V1PieceOutcome): string {
  switch (outcome.level) {
    case "sha":
      return `  ${outcome.number} — prouvée (empreinte ${outcome.archivedSha256.slice(0, 12)}…)`;
    case "contenu":
      return `  ${outcome.number} — prouvée par le contenu (archivé ${outcome.archivedSha256.slice(0, 12)}…, rendu ${outcome.renderedSha256.slice(0, 12)}…, ${String(outcome.differingImages)} image(s) différente(s))`;
    case "sans_document":
      return `  ${outcome.number} — sans document : convertie sans preuve d'archive`;
    case "non_prouvee":
      return `  ${outcome.number} — NON PROUVÉE${outcome.logoChanged ? " (logo changé)" : ""} : ${outcome.firstDifference}`;
  }
}
