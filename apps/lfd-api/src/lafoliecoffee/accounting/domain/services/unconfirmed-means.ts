import type { CollectionMandate } from "../ports/collection-mandates.reader.js";
import type { PayerStanding } from "../ports/payer-standing.reader.js";
import { isBillingPayerAt } from "./billing-payer-guard.js";
import type { PayerMeansEntry } from "./collection-means-timeline.js";

/** Ce qu'on sait d'un payeur chez une entité, pour dire si son moyen est choisi. */
export interface MeansEvidence {
  readonly entries: readonly PayerMeansEntry[];
  readonly mandates: readonly Pick<CollectionMandate, "creditorId">[];
}

/**
 * **Personne n'a dit comment ce payeur règle chez cette entité** : aucun moyen
 * choisi, programmé compris, et aucun mandat actif chez elle. Un mandat signé
 * vaut choix du prélèvement (décidé par Hugo le 2026-12-22, D2).
 *
 * Il est facturé au prélèvement, par défaut : c'est à l'équipe de confirmer.
 */
export function isMeansUnconfirmed(legalEntityId: string, evidence: MeansEvidence): boolean {
  return (
    evidence.entries.every((entry) => entry.cancelledAt !== null) &&
    !evidence.mandates.some((mandate) => mandate.creditorId === legalEntityId)
  );
}

/** Un compte dont le moyen compte : actif, au compte, facturé en son nom. */
export function settlesInOwnName(standing: PayerStanding, at: Date): boolean {
  return standing.active && standing.onAccount === true && isBillingPayerAt(standing, at);
}
