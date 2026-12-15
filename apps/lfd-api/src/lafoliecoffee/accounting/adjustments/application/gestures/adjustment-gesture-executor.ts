import type { AdjustmentProposalGesture, AdjustmentProposalView } from "@lfd/contracts";
import type { z } from "zod";

import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import type { TracedReason } from "../../domain/entities/accounting-adjustment.js";
import type { GestureDocument, GestureResult } from "../../domain/entities/adjustment-proposal.js";
import type { KeptOriginal } from "../../domain/events/proposal.events.js";
import type { LineReason } from "../../domain/value-objects/delivered-review-reason.js";

/** L'intention qui scelle le geste chez son propriétaire : acteur et clé dérivés de la proposition. */
export interface GestureIntent {
  readonly actorId: string;
  readonly key: string;
}

/**
 * Ce que le propriétaire répond avant de proposer : ce que l'auteur verra, ou
 * son refus. `payload`, quand il est là, est celui que la proposition range :
 * celui demandé, complété de ce que l'aperçu a vu d'informatif — jamais
 * comparé, la validation relit tout. Absent : celui demandé, tel quel.
 */
export type GesturePreview<S, P> =
  | { readonly kind: "possible"; readonly seen: S; readonly payload?: P }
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

/** Un motif rangé que la liste de son geste ne connaît plus : le CHECK l'interdit. */
export class GestureReasonUnknownError extends TechnicalError {
  constructor(gesture: string, reasonCode: string) {
    super(
      "accounting.proposal.reason_unknown",
      `La proposition (« ${gesture} ») porte le motif « ${reasonCode} », que son geste ne ` +
        "connaît pas : elle ne peut pas être montrée. Signalez ce cas à l'équipe technique.",
    );
  }
}

/**
 * **L'exécuteur d'un geste validé à deux** (`le-pointage-et-les-rattrapages.md`) : ce que la proposition et la validation savent d'un geste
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
  /** Les libellés des motifs du geste, tirés de son contrat : ce que « À valider » nomme. */
  abstract readonly reasonLabels: Readonly<Record<string, string>>;

  /** Le motif dans la liste du geste. @throws une `DomainError` hors liste ou trop long. */
  abstract reasonOf(reasonCode: string, reasonText: string): TracedReason;

  /** Ce que le geste ferait, sans rien écrire. */
  abstract preview(orderId: string, payload: P): Promise<GesturePreview<S, P>>;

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

  /**
   * Le libellé d'un motif rangé, sans rejuger le texte : une liste se lit
   * telle que la proposition l'a écrite.
   *
   * @throws {GestureReasonUnknownError} un code hors de la liste du geste.
   */
  reasonLabelOf(reasonCode: string): string {
    const label = new Map(Object.entries(this.reasonLabels)).get(reasonCode);
    if (label === undefined) {
      throw new GestureReasonUnknownError(this.gesture, reasonCode);
    }
    return label;
  }

  /**
   * Les motifs propres des lignes, que la trace et le fait de la validation
   * gardent. Un geste à un seul motif n'en a aucun : il ne la redéfinit pas.
   */
  lineReasonsOf(_payload: P): readonly LineReason[] {
    return [];
  }

  /**
   * Les remplacements dont l'article d'origine est laissé au client, que le
   * fait de la validation nomme. Un geste qui n'en connaît pas n'en a aucun.
   */
  keptOriginalsOf(_payload: P): readonly KeptOriginal[] {
    return [];
  }

  /**
   * Vrai : ce que l'auteur a vu change l'état des gestes commerciaux du bon, et
   * demande `b2b_accounting_adjustments_gesture:write`. Se lit sur `seen`, que
   * l'exécution recompare : un état qui a bougé depuis refuse, sans que le droit
   * ait à être rejugé à part.
   */
  changesGestures(_seen: S): boolean {
    return false;
  }

  /**
   * Les autres commandes que le geste change, en plus de celle de la
   * proposition : leur pointage tombe avec le sien.
   */
  otherOrdersOf(_payload: P): readonly string[] {
    return [];
  }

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
