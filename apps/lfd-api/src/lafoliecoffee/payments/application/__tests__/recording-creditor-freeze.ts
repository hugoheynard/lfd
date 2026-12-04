import { CreditorFreeze } from "../../../../legal-entities/channels/gestures/index.js";
import type { Steps } from "./payment-doubles.js";

/** Un gel demandé, tel que la frappe l'a passé. */
export interface MarkedFreeze {
  readonly legalEntityId: string;
  readonly at: Date;
}

/**
 * Le gel du titulaire, doublé : il garde chaque appel et marque sa place dans
 * le journal de bord, pour qu'on puisse affirmer qu'il tombe DANS l'unité de
 * travail de la frappe, avant le brouillon.
 */
export class RecordingCreditorFreeze extends CreditorFreeze {
  readonly marked: MarkedFreeze[] = [];

  constructor(private readonly steps?: Steps) {
    super();
  }

  markFirstMandateIssued(legalEntityId: string, at: Date): Promise<void> {
    this.steps?.log.push("freeze:mark");
    this.marked.push({ legalEntityId, at });
    return Promise.resolve();
  }
}
