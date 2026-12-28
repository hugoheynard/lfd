import type { PromoCodeSnapshot } from "../promo-code.js";

/** **Les codes promo, en lecture** (`plan-e4.md`, § 5.6). */
export abstract class PromoCodeReader {
  /** Le code en service de l'événement sous ces lettres (déjà en majuscules) ; `null` : aucun. */
  abstract inServiceByCode(eventId: string, code: string): Promise<PromoCodeSnapshot | null>;

  /** Les codes d'un événement, archivés compris, les plus récents d'abord. */
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<readonly PromoCodeSnapshot[]>;
}
