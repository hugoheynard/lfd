import { Injectable } from "@nestjs/common";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { EventNotices, TermsInForce } from "../../../programme/channels/index.js";
import type { AcceptedTerms, EntryTerms } from "../domain/accepted-terms.js";
import { SalesTermsMissingError, TermsChangedError } from "../domain/terms-errors.js";

/** Ce que l'écran a montré au moment où la case a été cochée. */
export interface SeenTerms {
  readonly versionId: string;
  /** L'empreinte des conditions d'entrée affichées ({@link TermsToAccept.entryPrint}). */
  readonly entryPrint: string;
}

/** Ce qu'il y a à accepter maintenant. */
export interface TermsToAccept extends SeenTerms {
  readonly entry: EntryTerms;
}

/**
 * **Les conditions d'un achat** (`documentation/legal/les-textes-legaux.md`) : les CGV de la
 * société qui vend, et ce que l'événement impose à l'entrée. Les deux se confrontent à ce
 * que l'acheteur a lu, quand il coche la case puis quand il paie.
 */
@Injectable()
export class SalesTermsDesk {
  constructor(
    private readonly terms: TermsInForce,
    private readonly notices: EventNotices,
  ) {}

  /** `null` : la société n'a pas de CGV publiées. */
  async toAccept(legalEntityId: string, eventId: string): Promise<TermsToAccept | null> {
    const versionId = await this.terms.salesTermsOf(legalEntityId);
    if (versionId === null) {
      return null;
    }
    const notice = await this.notices.of(eventId);
    const entry: EntryTerms = {
      minimumAge: notice?.minimumAge ?? null,
      entryConditions: notice?.entryConditions ?? null,
    };
    return { versionId, entry, entryPrint: entryPrintOf(entry) };
  }

  /**
   * @throws {SalesTermsMissingError} la société n'a pas de CGV publiées.
   * @throws {TermsChangedError} une autre version, celle d'un autre vendeur, ou d'autres
   *   conditions d'entrée.
   */
  async accept(
    seen: SeenTerms,
    legalEntityId: string,
    eventId: string,
    at: Date,
  ): Promise<AcceptedTerms> {
    const now = await this.toAccept(legalEntityId, eventId);
    if (now === null) {
      throw new SalesTermsMissingError();
    }
    if (now.versionId !== seen.versionId || now.entryPrint !== seen.entryPrint) {
      throw new TermsChangedError();
    }
    return { versionId: now.versionId, acceptedAt: at, entry: now.entry };
  }

  /**
   * Au moment de payer, ce qui a été accepté vaut-il encore ? Une case jamais cochée est
   * refusée par la sélection, dans ses mots.
   *
   * @throws les refus de {@link accept}.
   */
  async assertInForce(
    accepted: AcceptedTerms | null,
    legalEntityId: string,
    eventId: string,
  ): Promise<void> {
    if (accepted === null) {
      if ((await this.terms.salesTermsOf(legalEntityId)) === null) {
        throw new SalesTermsMissingError();
      }
      return;
    }
    const { versionId, entry, acceptedAt } = accepted;
    const seen = { versionId, entryPrint: entryPrintOf(entry) };
    await this.accept(seen, legalEntityId, eventId, acceptedAt);
  }
}

/** Champ par champ : l'ordre des clés d'un `jsonb` relu n'est pas celui d'origine. */
function entryPrintOf({ minimumAge, entryConditions }: EntryTerms): string {
  return intentSubject(
    "entry-terms",
    minimumAge,
    entryConditions?.fr ?? null,
    entryConditions?.en ?? null,
  );
}
