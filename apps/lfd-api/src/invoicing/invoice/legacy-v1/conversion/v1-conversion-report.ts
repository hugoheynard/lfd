import type { V1ConversionRun } from "./convert-v1.js";
import type { V1PieceOutcome } from "./v1-piece-proof.js";

/**
 * **Le rapport de `invoicing:convert-v1`** : une ligne par pièce, puis le
 * compte par niveau de preuve. Une seule pièce non prouvée et l'outil ne
 * convertit rien (`plan-bloc-invoicing.md`, § 5.3).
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

/**
 * Le rapport de `--apply` : celui de la relecture, puis ce qui a été écrit —
 * ou, si une pièce n'est pas prouvée, le geste de sortie pour chaque logo
 * changé (déposer l'ancien logo, relancer, remettre le nouveau).
 */
export function applyReport(run: V1ConversionRun, writtenLogos: readonly string[]): string {
  const logoLines = run.logos.map(({ number, logo }) =>
    logo.kind === "unsupported"
      ? `  ${number} — ${logo.reason}`
      : logo.kind === "none"
        ? `  ${number} — le document archivé ne porte aucun logo : retirer le logo courant, relancer, le remettre`
        : `  ${number} — logo archivé ressorti (${logo.extension})`,
  );
  return [
    conversionReport(run.outcomes, false),
    run.converted.length > 0
      ? `Converties et inscrites au journal : ${String(run.converted.length)}`
      : "Aucune pièce convertie.",
    ...logoLines,
    ...writtenLogos.map(
      (path) =>
        `  écrit : ${path} — le déposer sur la fiche de la société, relancer --apply, puis remettre le logo courant`,
    ),
    run.logos.some((one) => one.logo.kind === "file") && writtenLogos.length === 0
      ? "Relancer avec --logo-out <dossier> pour ressortir les logos archivés."
      : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}
