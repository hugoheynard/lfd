/**
 * **Le réglage « Le pointage retient la facture »**
 * (`le-pointage-et-les-rattrapages.md`). `null` : la ligne est absente —
 * rien n'est retenu, comme éteint.
 */
export interface PointageHold {
  readonly holds: boolean;
  /**
   * Le dernier allumage. Gardé et servi, il ne borne rien : allumé, tout bon
   * soldé est tenu d'être pointé, quelle que soit sa date (décidé par Hugo le
   * 2026-11-30).
   */
  readonly enabledFrom: Date;
}

/** Ce que la règle sait d'un bon pour dire s'il est tenu d'être pointé. */
export interface PointageStanding {
  /** Le jour (Paris, `AAAA-MM-JJ`) de son solde ; `null` : pas soldé. */
  readonly settledOn: string | null;
  /** Il porte au moins un rattrapage. */
  readonly adjusted: boolean;
  /** Il a un pointage vivant. */
  readonly pointed: boolean;
}

/**
 * **Ce bon retient-il la facture de son payeur faute d'être pointé ?**
 *
 * - réglage absent ou éteint : jamais ;
 * - pointé : jamais ;
 * - sinon, s'il porte un rattrapage, ou s'il est soldé — quel que soit le
 *   jour du solde : allumer retient aussi les bons d'avant l'allumage
 *   (décidé par Hugo le 2026-11-30).
 */
export function heldForPointage(standing: PointageStanding, hold: PointageHold | null): boolean {
  if (hold === null || !hold.holds || standing.pointed) {
    return false;
  }
  if (standing.adjusted) {
    return true;
  }
  return standing.settledOn !== null;
}

/** Le réglage tient-il des bons, aujourd'hui ? */
export function holdIsOn(hold: PointageHold | null): hold is PointageHold {
  return hold !== null && hold.holds;
}
