import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";
import type { CompanySnapshots } from "./company-snapshot.js";

/** Aucun client ne porte cet identifiant. */
export class UnknownClientError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super(
      "client.not_found",
      `Client « ${companyId} » introuvable. Rouvrir sa fiche depuis la liste des comptes ` +
        `clients : cet identifiant n'existe pas.`,
    );
  }
}

/**
 * **Une liste vide n'est rendue que pour un client qui existe.** Sans ce
 * refus, « il n'a rien » et « il n'existe pas » se lisent pareil, et
 * l'appelant, un agent surtout, prend le second pour le premier.
 *
 * À appeler quand la liste est vide seulement : une ligne suffit à prouver que
 * le client existe. Un client supprimé existe encore : sa liste se lit.
 *
 * @throws {UnknownClientError} aucun client à cet identifiant.
 */
export async function requireKnownClient(
  companies: CompanySnapshots,
  companyId: string,
): Promise<void> {
  if ((await companies.of(companyId)) === null) {
    throw new UnknownClientError(companyId);
  }
}
