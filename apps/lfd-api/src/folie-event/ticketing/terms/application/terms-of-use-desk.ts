import { Injectable } from "@nestjs/common";

import { TermsInForce } from "../../../programme/channels/index.js";
import { NO_TERMS_OF_USE, type AcceptedTermsOfUse } from "../domain/accepted-terms.js";
import { TermsChangedError, TermsNotAcceptedError } from "../domain/terms-errors.js";

/**
 * **Les conditions d'utilisation**, sur les chemins sans paiement : s'inscrire, prendre une
 * invitation, accepter un billet, en remettre un en vente. Rien de publié : rien à cocher.
 */
@Injectable()
export class TermsOfUseDesk {
  constructor(private readonly terms: TermsInForce) {}

  /**
   * @throws {TermsNotAcceptedError} la case n'est pas cochée.
   * @throws {TermsChangedError} une autre version est en vigueur.
   */
  async accept(versionId: string | null, at: Date): Promise<AcceptedTermsOfUse> {
    const inForce = await this.terms.termsOfUse();
    if (inForce === null) {
      return NO_TERMS_OF_USE;
    }
    if (versionId === null) {
      throw new TermsNotAcceptedError();
    }
    if (versionId !== inForce) {
      throw new TermsChangedError();
    }
    return { termsVersionId: inForce, termsAcceptedAt: at };
  }
}
