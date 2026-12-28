import { holderEmail, holderName, MAX_HOLDER_NAME } from "../../registration/domain/registrant.js";
import { InvalidOfferError } from "./offer-errors.js";

export type OfferLanguage = "fr" | "en";

export interface OfferRecipientInput {
  readonly name: string;
  readonly email: string;
  readonly language: OfferLanguage;
  readonly count: number;
}

/**
 * **Une personne à qui l'équipe offre des billets** : son nom et son adresse,
 * rangés comme ceux d'un inscrit, la langue de ses e-mails et le nombre de
 * billets. Aucun plafond par adresse : l'équipe offre ce qu'elle décide
 * (`plan-e2.md`, § 5.5) ; la jauge et le quota d'offerts restent.
 */
export class OfferRecipient {
  private constructor(
    readonly name: string,
    readonly email: string,
    readonly language: OfferLanguage,
    readonly count: number,
  ) {}

  /** @throws {InvalidOfferError} un nom vide ou trop long, une adresse illisible, aucun billet. */
  static of(input: OfferRecipientInput): OfferRecipient {
    const email = holderEmail(input.email);
    const name = holderName(input.name);
    if (email === null) {
      throw new InvalidOfferError(
        `L'adresse « ${input.email.trim()} » ne se lit pas : corrigez-la, les billets y seront envoyés.`,
      );
    }
    if (name === null) {
      throw new InvalidOfferError(
        `Chaque personne a un nom, en ${String(MAX_HOLDER_NAME)} caractères au plus : il figure sur ses billets.`,
      );
    }
    if (!Number.isSafeInteger(input.count) || input.count < 1) {
      throw new InvalidOfferError(`Offrez au moins un billet à ${name}.`);
    }
    return new OfferRecipient(name, email, input.language, input.count);
  }
}

/**
 * Une liste d'au moins une personne, chacune validée.
 *
 * @throws {InvalidOfferError} une liste vide, ou une personne mal décrite.
 */
export function offerRecipients(inputs: readonly OfferRecipientInput[]): readonly OfferRecipient[] {
  if (inputs.length === 0) {
    throw new InvalidOfferError("Donnez au moins une personne à qui offrir des billets.");
  }
  return inputs.map((input) => OfferRecipient.of(input));
}

/** Le nombre de billets de toute la liste. */
export function ticketCountOf(recipients: readonly OfferRecipient[]): number {
  return recipients.reduce((sum, { count }) => sum + count, 0);
}
