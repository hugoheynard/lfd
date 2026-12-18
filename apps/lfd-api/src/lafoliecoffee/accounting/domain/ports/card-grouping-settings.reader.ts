import type { PayerCardGroupingEntry } from "../services/card-grouping-timeline.js";

/**
 * Port de LECTURE des réglages de facture carte de TOUS les payeurs d'une
 * entité — ce que l'émission d'une clôture parcourt pour trouver les payeurs
 * regroupés (`plan-facture-carte-regroupee.md`, § 3.4). Un payeur sans ligne
 * n'y est pas : il a une facture par commande.
 */
export abstract class CardGroupingSettingsReader {
  /** Les segments, annulés compris, par payeur. */
  abstract settingsOf(
    legalEntityId: string,
  ): Promise<ReadonlyMap<string, readonly PayerCardGroupingEntry[]>>;
}
