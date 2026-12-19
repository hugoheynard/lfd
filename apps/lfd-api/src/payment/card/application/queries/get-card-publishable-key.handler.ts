import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { GetCardPublishableKeyQuery } from "../../../channels/requests/get-card-publishable-key.query.js";
import { CardAccountChoice } from "../card-account-choice.js";

/**
 * La clé publique du compte qui encaisse ce sujet (plan M2, §4.2) — lue sur le
 * prestataire du compte, jamais dans une colonne. Par type : le défaut ; par
 * sujet : le compte de sa ligne.
 */
@QueryHandler(GetCardPublishableKeyQuery)
export class GetCardPublishableKeyHandler implements IQueryHandler<
  GetCardPublishableKeyQuery,
  string
> {
  constructor(private readonly choice: CardAccountChoice) {}

  /** `async` : un refus de configuration part en promesse rejetée, jamais en exception synchrone. */
  async execute(query: GetCardPublishableKeyQuery): Promise<string> {
    const chosen =
      query.subjectId === undefined
        ? this.choice.forSubjectType(query.subjectType)
        : await this.choice.forSubject({ type: query.subjectType, id: query.subjectId });
    return chosen.provider.publishableKey();
  }
}
