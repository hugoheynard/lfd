import { createHash } from "node:crypto";

import type { SeatingServiceSheetView } from "@lfd/backoffice-contracts";

/**
 * L'empreinte de la fiche TELLE QUE CETTE PERSONNE LA REÇOIT, sans l'heure de
 * lecture. Sans `seating_allergies`, la vue ne porte aucune allergie :
 * l'empreinte ne bouge donc pas quand une réponse change, et ne la trahit pas.
 */
export function sheetFingerprint(
  sheet: Omit<SeatingServiceSheetView, "readAt" | "fingerprint">,
): string {
  return createHash("sha256").update(JSON.stringify(sheet), "utf8").digest("hex");
}
