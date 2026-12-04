import type { V1PieceOutcome } from "../../v1-piece-proof.js";

/** Une pièce v1 relue et ce que la preuve en conclut. */
export interface ProvedV1Piece {
  readonly invoiceId: string;
  readonly outcome: V1PieceOutcome;
}

/**
 * **Prouver les pièces v1** : traduire chaque corps, le rendre en mémoire, le
 * comparer à son document archivé — sans rien écrire. Lit le stockage : à
 * appeler HORS de toute transaction.
 */
export abstract class V1PieceProver {
  /** Les pièces au corps v1 qui restent, sans les relire. */
  abstract countPieces(): Promise<number>;
  /** Toutes les pièces v1, dans l'ordre d'émission, prouvées une à une. */
  abstract proveAll(): Promise<readonly ProvedV1Piece[]>;
}
