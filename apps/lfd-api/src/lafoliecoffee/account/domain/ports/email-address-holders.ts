import type { EmailHolder } from "../entities/counter-particular-file.js";
import type { EmailAddress } from "../value-objects/email-address.js";

/**
 * Port de **lecture** : la fiche qui porte déjà une adresse, quelle qu'elle
 * soit — particulier, invité de la boutique, compte.
 *
 * `users.email` n'a pas d'index unique et ne peut pas en avoir (deux lignes,
 * deux histoires) : la lecture pose d'abord un verrou de transaction sur
 * l'adresse normalisée, tenu jusqu'au `COMMIT`. À appeler sous une unité de
 * travail, avant l'écriture qu'elle protège : deux comptoirs qui posent la
 * même adresse au même instant ne la posent pas deux fois.
 */
export abstract class EmailAddressHolders {
  /** La plus ancienne fiche qui porte `email`, ou `null`. */
  abstract holderUnderLock(email: EmailAddress): Promise<EmailHolder | null>;
}
