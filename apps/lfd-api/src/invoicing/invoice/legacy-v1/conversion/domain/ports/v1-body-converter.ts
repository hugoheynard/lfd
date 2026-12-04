import type { V1PieceOutcome } from "../../v1-piece-proof.js";

/** Une pièce prouvée, prête à convertir. */
export type ProvenV1Piece = Exclude<V1PieceOutcome, { readonly level: "non_prouvee" }>;

/**
 * **Le seul chemin d'écriture de la conversion** (`plan-conversion-au-back-office.md`,
 * § 2.1) : réécrit le corps de chaque pièce en v2 et l'inscrit au journal
 * `invoice_body_conversion`, dans la transaction de l'appelant — tout ou rien.
 * Un seul appelant : le handler de `ApplyV1ConversionCommand`.
 */
export abstract class V1BodyConverter {
  /**
   * @throws {V1ConversionRacedError} une pièce n'est plus v1 (convertie entre-temps).
   */
  abstract convertAll(pieces: readonly ProvenV1Piece[], at: Date): Promise<void>;
}
