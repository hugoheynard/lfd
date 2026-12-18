import { InvalidRegistrationError } from "./registration-errors.js";

export type RegistrationLanguage = "fr" | "en";

const MAX_NAME = 120;
const MAX_EMAIL = 254;
/** La forme seulement : la boîte existe, ou l'e-mail rebondit. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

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
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim().replace(/\s+/gu, " ");
    if (email.length > MAX_EMAIL || !EMAIL.test(email)) {
      throw new InvalidRegistrationError(
        "Cette adresse e-mail ne se lit pas : vérifiez-la, vos billets y seront envoyés.",
      );
    }
    if (name === "" || name.length > MAX_NAME) {
      throw new InvalidRegistrationError(
        `Donnez votre nom, en ${String(MAX_NAME)} caractères au plus : il figure sur vos billets.`,
      );
    }
    return new Registrant(email, name, input.language);
  }
}
