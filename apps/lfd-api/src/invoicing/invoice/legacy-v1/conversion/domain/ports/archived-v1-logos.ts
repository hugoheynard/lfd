import type { ArchivedLogo } from "../../archived-logo.js";

/**
 * **Le logo ressorti du PDF archivé d'une pièce** — pour le geste de sortie
 * d'une pièce « logo changé » : redéposer l'ancien logo, relancer l'essai.
 * Lit le stockage : hors de toute transaction.
 */
export abstract class ArchivedV1Logos {
  /** `null` : la pièce n'existe pas, ou n'a pas de document archivé. */
  abstract logoOf(invoiceId: string): Promise<ArchivedLogo | null>;
}
