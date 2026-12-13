import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des value objects que plusieurs contextes du catalogue partagent
 * (`plan-catalogue.md`, § 5.5) : l'adresse d'une page, ses textes pour les
 * moteurs de recherche, un colis. Chaque message nomme le cas et la forme
 * attendue : il est lu par l'équipe du catalogue, sans le code sous les yeux.
 */

export class InvalidSlugError extends DomainError {
  constructor(value: string, maxLength: number) {
    super(
      "folie_shop.slug_invalid",
      `« ${value} » n'est pas une adresse de page : écrivez-la en minuscules sans accents, chiffres et tirets, sans tiret au début ni à la fin, ${String(maxLength)} caractères au plus (ex. t-shirts-enfant).`,
    );
  }
}

export class InvalidSeoTextError extends DomainError {
  constructor(field: string, locale: string, maxLength: number, length: number) {
    super(
      "folie_shop.seo_text_invalid",
      `Le ${field} pour les moteurs de recherche (${locale}) fait ${String(length)} caractères : raccourcissez-le à ${String(maxLength)} au plus.`,
    );
  }
}

export class InvalidParcelError extends DomainError {
  constructor(detail: string) {
    super(
      "folie_shop.parcel_invalid",
      `Le colis est mal décrit : ${detail}. Saisissez des nombres entiers strictement positifs, en millimètres pour les dimensions et en grammes pour le poids.`,
    );
  }
}
