import { InvalidRegistrationError } from "./registration-errors.js";

export type RegistrationLanguage = "fr" | "en";

/** Le nom d'une personne sur ses billets, en caractères au plus. */
export const MAX_HOLDER_NAME = 120;
const MAX_EMAIL = 254;
/** La forme seulement : la boîte existe, ou l'e-mail rebondit. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/**
 * Une adresse rangée comme les billets la gardent : en minuscules, et rien
 * d'autre. `null` : elle ne se lit pas.
 */
export function holderEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return email.length > MAX_EMAIL || !EMAIL.test(email) ? null : email;
}

/** Un nom rangé comme les billets le gardent. `null` : vide ou trop long. */
export function holderName(input: string): string | null {
  const name = input.trim().replace(/\s+/gu, " ");
  return name === "" || name.length > MAX_HOLDER_NAME ? null : name;
}

/**
 * **Qui s'inscrit** : un nom, une adresse et une langue. L'adresse se range en
 * minuscules, et c'est la seule normalisation : `nom+soiree@…` reste une autre
 * adresse (`plan-e2.md`, § 5.2 — un plafond contre l'erreur, pas contre l'abus).
 */
export class Registrant {
  private constructor(
    readonly email: string,
    readonly name: string,
    readonly language: RegistrationLanguage,
  ) {}

  /** @throws {InvalidRegistrationError} un nom vide ou trop long, une adresse illisible. */
  static of(input: {
    readonly email: string;
    readonly name: string;
    readonly language: RegistrationLanguage;
  }): Registrant {
    const email = holderEmail(input.email);
    const name = holderName(input.name);
    if (email === null) {
      throw new InvalidRegistrationError(
        "Cette adresse e-mail ne se lit pas : vérifiez-la, vos billets y seront envoyés.",
      );
    }
    if (name === null) {
      throw new InvalidRegistrationError(
        `Donnez votre nom, en ${String(MAX_HOLDER_NAME)} caractères au plus : il figure sur vos billets.`,
      );
    }
    return new Registrant(email, name, input.language);
  }
}
