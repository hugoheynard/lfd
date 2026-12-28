import type { AcceptedTermsOfUse } from "../../../terms/domain/accepted-terms.js";
import type { OfferLink } from "../offer-link.js";

export abstract class OfferLinkRepository {
  abstract add(link: OfferLink): Promise<void>;

  /** Sa séance, sans verrou : de quoi prendre l'événement avant le lien. `null` : inconnu. */
  abstract sessionOf(linkId: string): Promise<string | null>;

  /** Verrouillé jusqu'à la fin de la transaction, et combien de places sont prises. */
  abstract load(
    linkId: string,
  ): Promise<{ readonly link: OfferLink; readonly claimed: number } | null>;

  /** Écrit la fermeture : rien d'autre d'un lien ne change. */
  abstract saveClosing(link: OfferLink): Promise<void>;

  /** L'offre que cette adresse a déjà prise par ce lien ; `null` : aucune. */
  abstract offerOf(linkId: string, addressPrint: string): Promise<string | null>;

  /** Unique par lien et par adresse, en base. */
  abstract claim(claim: OfferLinkClaim): Promise<void>;

  /** Un report : les liens suivent la séance qui remplace la leur. */
  abstract follow(legalEntityId: string, fromSessionId: string, toSessionId: string): Promise<void>;
}

export interface OfferLinkClaim extends AcceptedTermsOfUse {
  readonly linkId: string;
  /** L'empreinte SHA-256 de l'adresse, jamais l'adresse. */
  readonly addressPrint: string;
  readonly offerId: string;
  readonly claimedAt: Date;
}
