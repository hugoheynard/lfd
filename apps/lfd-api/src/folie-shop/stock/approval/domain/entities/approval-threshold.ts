import { centsFromMillicents, MILLICENTS_PER_CENT, millicentsFromCents } from "@lfd/money";

import { InvalidApprovalThresholdError } from "../errors/approval-errors.js";

/** Ce qui est réglé, et par qui. */
export interface ApprovalThresholdSnapshot {
  readonly amountMillicents: bigint;
  readonly setBy: string;
  readonly setAt: Date;
}

/**
 * **Le seuil d'approbation** (`plan-stock.md`, § 5.8) : au-dessus, un écart
 * d'inventaire ou une perte attend une autre personne. Un seul pour la
 * société.
 *
 * Tant qu'il n'est pas réglé, **tout** demande une approbation : le système
 * n'invente pas de montant à la place de la direction.
 */
export class ApprovalThreshold {
  private constructor(private state: ApprovalThresholdSnapshot | null) {}

  static unset(): ApprovalThreshold {
    return new ApprovalThreshold(null);
  }

  static rehydrate(snapshot: ApprovalThresholdSnapshot): ApprovalThreshold {
    return new ApprovalThreshold(snapshot);
  }

  /** En centimes ; `null` : pas réglé. */
  get amountCents(): number | null {
    return this.state === null ? null : centsFromMillicents(Number(this.state.amountMillicents));
  }

  /**
   * @returns `false` si c'est déjà le sien.
   * @throws {InvalidApprovalThresholdError} pas un nombre entier de centimes, ou négatif.
   */
  change(amountCents: number, by: string, at: Date): boolean {
    const exact = Number.isSafeInteger(amountCents * MILLICENTS_PER_CENT);
    if (!Number.isInteger(amountCents) || !exact || amountCents < 0) {
      throw new InvalidApprovalThresholdError();
    }
    const amountMillicents = BigInt(millicentsFromCents(amountCents));
    if (this.state?.amountMillicents === amountMillicents) {
      return false;
    }
    this.state = { amountMillicents, setBy: by, setAt: at };
    return true;
  }

  /**
   * Cette valeur attend-elle une autre personne ? Strictement au-dessus du
   * seuil, ou toujours tant qu'aucun n'est réglé.
   *
   * @param valueMillicents la somme des valeurs absolues : un plus ne compense pas un moins.
   */
  requiresApproval(valueMillicents: bigint): boolean {
    return this.state === null || valueMillicents > this.state.amountMillicents;
  }

  /**
   * Les mêmes, ligne par ligne. Une ligne à zéro attend toujours : elle porte
   * sur des pièces dont on n'a pas le coût (jamais valorisées, ou entrées hors
   * commande sans coût connu), et ce zéro ne prouve pas qu'elles sont sous le
   * seuil.
   */
  requiresApprovalOf(lineValues: readonly bigint[]): boolean {
    const weights = lineValues.map((value) => (value < 0n ? -value : value));
    return (
      weights.includes(0n) || this.requiresApproval(weights.reduce((sum, one) => sum + one, 0n))
    );
  }

  toPersistence(): ApprovalThresholdSnapshot | null {
    return this.state;
  }
}
