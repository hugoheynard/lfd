import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { JourneyFactPayloadError } from "../errors/journey-fact-payload.error.js";
import { ACCOUNT_FACTS } from "./account-facts.js";
import { journeyPayload } from "./journey-fact-reader.js";

/**
 * Étape d'activation franchie — aligné sur les **pièces** (`ActivationPiece`) :
 * TVA renseignée, KBIS déposé, adresse de facturation / de livraison saisie.
 */
export type ActivationStep = "vat" | "kbis" | "billing" | "delivery";

const ACTIVATION_STEPS: readonly ActivationStep[] = ["vat", "kbis", "billing", "delivery"];

/** Nom STABLE du fait, clé de routage vers `@DurableHandler`. */
export const COMPANY_STEP_REACHED = ACCOUNT_FACTS.companyStepReached;

/**
 * **Une pièce d'activation vient d'être fournie** — fait durable, écrit dans la
 * boîte d'envoi par la transaction qui enregistre la pièce. C'est ce flux qui
 * alimente la complétion et les frictions de l'entonnoir : quelles pièces
 * manquent, et depuis combien de temps.
 *
 * Clé `company.step_reached:<companyId>:<step>` : une étape ne s'annonce
 * qu'une fois par société. Refranchir la même pièce n'écrit rien de plus, et
 * c'est la PREMIÈRE fois qui compte.
 */
export class CompanyStepReachedEvent implements DurableEvent {
  constructor(
    readonly companyId: string,
    /** Le nom de la société au moment de l'étape (lot B du plan des phrases). */
    readonly companyName: string,
    readonly step: ActivationStep,
  ) {}

  durableFact(): DurableFact {
    return {
      type: COMPANY_STEP_REACHED,
      key: `${COMPANY_STEP_REACHED}:${this.companyId}:${this.step}`,
      payload: { companyId: this.companyId, companyName: this.companyName, step: this.step },
    };
  }

  /** @throws {JourneyFactPayloadError} une charge hors forme — faute d'émetteur. */
  static fromPayload(payload: Readonly<Record<string, unknown>>): CompanyStepReachedEvent {
    const read = journeyPayload(payload);
    const companyId = read.text("companyId");
    const companyName = read.text("companyName");
    const step = ACTIVATION_STEPS.find((known) => known === payload["step"]);
    if (companyId === null || companyName === null || step === undefined) {
      throw new JourneyFactPayloadError(COMPANY_STEP_REACHED);
    }
    return new CompanyStepReachedEvent(companyId, companyName, step);
  }
}
