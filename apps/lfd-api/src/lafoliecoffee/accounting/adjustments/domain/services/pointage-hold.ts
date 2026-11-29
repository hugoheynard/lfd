import { instantToLocal } from "@lfd/contracts";

/**
 * **Le réglage « Le pointage retient la facture »**
 * (`plan-pointage-avant-facture.md`, § 28). `null` : la ligne est absente —
 * rien n'est retenu, comme éteint.
 */
export interface PointageHold {
  readonly holds: boolean;
  /** La mise en service du blocage, reposée à chaque allumage. */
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
 * - sinon, s'il porte un rattrapage (un rattrapage marque toujours le bon,
 *   même daté d'avant la mise en service), ou s'il a été soldé à partir du
 *   jour de Paris de la mise en service — les mois d'avant ne se retrouvent
 *   pas retenus d'un coup.
 */
export function heldForPointage(standing: PointageStanding, hold: PointageHold | null): boolean {
  if (hold === null || !hold.holds || standing.pointed) {
    return false;
  }
  if (standing.adjusted) {
    return true;
  }
  return standing.settledOn !== null && standing.settledOn >= instantToLocal(hold.enabledFrom).day;
}

/** Le réglage tient-il des bons, aujourd'hui ? */
export function holdIsOn(hold: PointageHold | null): hold is PointageHold {
  return hold !== null && hold.holds;
}
