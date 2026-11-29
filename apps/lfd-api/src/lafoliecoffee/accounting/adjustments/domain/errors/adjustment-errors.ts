import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Le motif d'un rattrapage est incomplet** : « Autre » sans texte, ou un
 * texte trop long. Un 400 : rien n'est enregistré, et la phrase dit quoi
 * compléter dans le dialogue.
 */
export class AdjustmentReasonInvalidError extends DomainError {
  constructor(reason: string) {
    super("accounting.adjustment.reason_invalid", reason);
  }
}
