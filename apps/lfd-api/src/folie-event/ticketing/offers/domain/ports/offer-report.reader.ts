import type { OfferReason } from "../ticket-offer.js";

/** Des billets offerts, comptés par motif et par personne de l'équipe. */
export interface OfferReportLine {
  readonly reason: OfferReason;
  readonly offeredBy: string;
  readonly validCount: number;
  /** La somme des valeurs des billets encore valides. */
  readonly validValueCents: number;
  readonly cancelledCount: number;
}

/** **Le bilan des offerts d'un événement** (`plan-e2.md`, § 5.5), lu sur les tables de la billetterie. */
export abstract class OfferReportReader {
  /** Une ligne par couple motif–personne ; aucune : rien n'a été offert. */
  abstract of(eventId: string, legalEntityId: string): Promise<readonly OfferReportLine[]>;
}
