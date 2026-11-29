import type { AdjustmentProposalGesture, AdjustmentProposalView } from "@lfd/contracts";
import type { z } from "zod";

import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import type { TracedReason } from "../../domain/entities/accounting-adjustment.js";
import type { GestureDocument, GestureResult } from "../../domain/entities/adjustment-proposal.js";

/** L'intention qui scelle le geste chez son propriétaire : acteur et clé dérivés de la proposition. */
export interface GestureIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que le propriétaire répond avant de proposer : ce que l'auteur verra, ou son refus. */
export type GesturePreview<S> =
  | { readonly kind: "possible"; readonly seen: S }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/** Ce que la validation demande au propriétaire. */
export interface GestureExecution<P, S> {
  /** La proposition validée : le propriétaire peut la nommer dans ce qu'il écrit. */
  readonly proposalId: string;
  readonly orderId: string;
  readonly payload: P;
  readonly seen: S;
  readonly reasonCode: string;
  readonly reasonText: string;
  /** L'auteur de la proposition : c'est lui qui a constaté, le propriétaire l'écrit. */
  readonly authorStaffId: string;
  readonly intent: GestureIntent;
}

/** Un document de geste, rangé en base, que le schéma de son geste ne relit plus. */
export class GestureDocumentUnreadableError extends TechnicalError {
  constructor(gesture: string, part: "payload" | "seen", cause: unknown) {
    super(
      "accounting.proposal.document_unreadable",
      `La proposition (« ${gesture} ») porte un ${part} que son geste ne sait plus lire : rien ` +
        "n'a été fait. Signalez ce cas à l'équipe technique.",
      cause,
    );
  }
}

/**
 * **L'exécuteur d'un geste validé à deux** (`plan-pointage-avant-facture.md`,
 * §§ 26 et 29) : ce que la proposition et la validation savent d'un geste
 * d'argent, sans le connaître. Chaque geste est une classe — l'annulation
 * constatée, le livré corrigé —, rangée dans le registre
 * ({@link AdjustmentGestureExecutors}) par la composition ; la validation ne
 * change pas quand un geste s'ajoute.
 *
 * Le propriétaire du geste le rejuge à l'exécution et compare `seen` avant
 * d'écrire, avec la même fonction que l'aperçu ; l'intention, dérivée de la
 * proposition, rend un geste déjà fait sans le refaire.
 */
export abstract class AdjustmentGestureExecutor<
  P extends GestureDocument = GestureDocument,
  S extends GestureDocument = GestureDocument,
> {
  /** La valeur du CHECK `accounting_adjustment_proposal_gesture_known`, et le geste de la trace. */
  abstract readonly gesture: AdjustmentProposalGesture;
  /** Ce que la cloche dit du geste : « annulation constatée », « livré corrigé ». */
  abstract readonly label: string;
  abstract readonly payloadSchema: z.ZodType<P>;
  abstract readonly seenSchema: z.ZodType<S>;

  /** Le motif dans la liste du geste. @throws une `DomainError` hors liste ou trop long. */
  abstract reasonOf(reasonCode: string, reasonText: string): TracedReason;

  /** Ce que le geste ferait, sans rien écrire. */
  abstract preview(orderId: string, payload: P): Promise<GesturePreview<S>>;

  /**
   * Le geste, chez son propriétaire, scellé par `intent` : rend ce qu'il a
   * fait, plat. Rejoué sous la même intention, le propriétaire rend le même
   * résultat sans refaire le geste — la validation le garde sur la proposition.
   */
  abstract execute(execution: GestureExecution<P, S>): Promise<GestureResult>;

  /**
   * Vrai : cette erreur du propriétaire est une panne, pas un refus — la
   * proposition attend de nouveau au lieu d'échouer (§ 30, S5). Les erreurs
   * techniques le sont toujours, sans que l'exécuteur ait à le dire.
   */
  abstract interrupts(error: unknown): boolean;

  /** Ce que « À valider » montre du geste. */
  abstract actViewOf(payload: P, seen: S): AdjustmentProposalView["act"];

  /** @throws {GestureDocumentUnreadableError} la forme ne tient plus. */
  readPayload(raw: GestureDocument): P {
    const parsed = this.payloadSchema.safeParse(raw);
    if (!parsed.success) {
      throw new GestureDocumentUnreadableError(this.gesture, "payload", parsed.error);
    }
    return parsed.data;
  }

  /** @throws {GestureDocumentUnreadableError} la forme ne tient plus. */
  readSeen(raw: GestureDocument): S {
    const parsed = this.seenSchema.safeParse(raw);
    if (!parsed.success) {
      throw new GestureDocumentUnreadableError(this.gesture, "seen", parsed.error);
    }
    return parsed.data;
  }
}
