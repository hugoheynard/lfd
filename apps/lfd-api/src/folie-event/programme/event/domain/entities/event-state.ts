import type { EventContent } from "./event-content.js";
import { DRAFT, type Standing } from "./event-lifecycle.js";
import type { EventOrigin } from "./event-origin.js";

/** Tout ce qui change dans un événement ; chaque écriture fait avancer la version. */
export interface EventState {
  readonly content: EventContent;
  readonly standing: Standing;
  /** `null` : un événement isolé. */
  readonly origin: EventOrigin | null;
  /** Le nombre de billets offerts au plus ; `null` : sans quota. */
  readonly offerQuota: number | null;
  /** Les heures avant la séance où l'acheteur peut demander un remboursement ; `null` : jamais. */
  readonly buyerRefundHoursBefore: number | null;
  readonly version: number;
}

export function newState(content: EventContent, origin: EventOrigin | null = null): EventState {
  return {
    content,
    standing: DRAFT,
    origin,
    offerQuota: null,
    buyerRefundHoursBefore: null,
    version: 1,
  };
}
