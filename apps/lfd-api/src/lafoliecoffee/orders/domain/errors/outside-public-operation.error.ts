import { OUTSIDE_PUBLIC_OPERATION } from "@lfd/contracts";

import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Un particulier demande un article hors de l'opération que l'équipe a choisi de
 * leur vendre seule (**409**).
 *
 * Un GARDE : la boutique ne leur montre que l'opération, et ce refus n'arrive
 * que d'un panier commencé avant le choix, ou d'un appel direct.
 */
export class OutsidePublicOperationError extends BusinessError {
  /** @param operation `null` : l'opération choisie n'est plus montrée, rien n'est en vente. */
  constructor(
    readonly articles: readonly string[],
    readonly operation: string | null,
  ) {
    super(OUTSIDE_PUBLIC_OPERATION, phraseOf(articles, operation));
  }
}

function phraseOf(articles: readonly string[], operation: string | null): string {
  if (operation === null) {
    return "La boutique en ligne n'a rien à vendre aux particuliers pour le moment. Réessayez plus tard, ou commandez dans l'une de nos boutiques.";
  }
  const only = `En ce moment, la boutique en ligne ne vend aux particuliers que les articles de « ${operation} ».`;
  const named = articles.map((name) => `« ${name} »`).join(", ");
  return named === "" ? only : `${only} Retirez de votre commande : ${named}.`;
}
