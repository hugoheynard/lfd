import { InvalidPhoneError } from "../errors/account-errors.js";
import { phoneMatchKey } from "../services/phone-match-key.js";
import { EmailAddress } from "./email-address.js";
import { PersonName } from "./person-name.js";
import { PhoneNumber } from "./phone-number.js";

/** Une saisie vide (blancs compris) dit « pas de valeur ». */
function blankToNull(raw: string | undefined): string | null {
  return raw === undefined || raw.trim() === "" ? null : raw;
}

/**
 * **La personne qu'une équipe inscrit au comptoir** : prénom et téléphone
 * obligatoires ; l'adresse et le nom de famille facultatifs (Hugo, 2026-12-18 —
 * une commande se prend au comptoir pour qui n'a pas d'e-mail).
 *
 * L'absence est `null`, jamais une chaîne vide : un rapprochement par adresse
 * ne peut donc pas comparer deux fiches sans adresse. L'adresse sort normalisée
 * par `EmailAddress` (minuscules, sans blancs) ; le téléphone est gardé tel que
 * saisi, et sa clé de rapprochement (`phoneMatchKey`) sert à reconnaître une
 * fiche existante.
 */
export class ParticularIdentity {
  private constructor(
    readonly firstName: PersonName,
    readonly lastName: PersonName | null,
    readonly email: EmailAddress | null,
    readonly phone: PhoneNumber,
  ) {}

  /**
   * @throws {InvalidEmailError} l'adresse n'en est pas une.
   * @throws {InvalidPersonNameError} le prénom est vide, ou un nom trop long.
   * @throws {InvalidPhoneError} le téléphone manque ou ne ressemble pas à un numéro.
   */
  static declare(raw: {
    readonly firstName: string;
    readonly lastName?: string | undefined;
    readonly email?: string | undefined;
    readonly phone: string;
  }): ParticularIdentity {
    const phone = PhoneNumber.create(raw.phone);
    // `PhoneNumber` admet le vide (un contact noté peut ne pas en avoir) : le
    // refus vit ici, où la règle est vraie.
    if (phone.isEmpty) {
      throw new InvalidPhoneError(
        raw.phone,
        "obligatoire pour inscrire un particulier au comptoir",
      );
    }
    const lastName = blankToNull(raw.lastName);
    const email = blankToNull(raw.email);
    return new ParticularIdentity(
      PersonName.create(raw.firstName, "Prénom"),
      lastName === null ? null : PersonName.create(lastName, "Nom"),
      email === null ? null : EmailAddress.create(email),
      phone,
    );
  }

  /** La clé qui reconnaît ce numéro sous une autre graphie. */
  get phoneKey(): string {
    return phoneMatchKey(this.phone.value);
  }
}
