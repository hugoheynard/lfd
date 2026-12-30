import type { MandateDateHolder } from "../ports/mandate-date-holder.reader.js";

/** Un fichier qui porte le mandat : un lot, ou un export pour la banque. */
export interface MandateFileTrace {
  readonly kind: "batch" | "export";
  readonly createdAt: Date;
  /** Annulé ou abandonné : plus personne ne l'enverra. */
  readonly withdrawn: boolean;
  /** Déposé, rejeté ou importé : la banque l'a eu, ou quelqu'un l'a déclaré. */
  readonly concluded: boolean;
  readonly lastDownloadedAt: Date | null;
}

/**
 * Avant ce jour, un téléchargement n'était pas toujours enregistré (colonnes
 * ajoutées le 2026-10-24, sans reprise) : une absence de date n'y prouve rien.
 */
export const DOWNLOADS_RECORDED_SINCE = new Date("2026-11-01T00:00:00.000Z");

/** Le fichier a-t-il pu partir ? Dans le doute, oui. */
function maybeSent(file: MandateFileTrace): boolean {
  return (
    file.concluded || file.lastDownloadedAt !== null || file.createdAt < DOWNLOADS_RECORDED_SINCE
  );
}

/**
 * Ce qui retient la date : « envoyé » d'abord, parce qu'il n'a pas de sortie et
 * que conseiller d'annuler un lot n'y changerait rien.
 */
export function mandateDateHolderOf(
  files: readonly MandateFileTrace[],
  tested: boolean,
): MandateDateHolder | null {
  if (tested || files.some(maybeSent)) {
    return "sent";
  }
  const open = files.find((file) => !file.withdrawn);
  if (open === undefined) {
    return null;
  }
  return open.kind === "batch" ? "open_batch" : "open_export";
}
