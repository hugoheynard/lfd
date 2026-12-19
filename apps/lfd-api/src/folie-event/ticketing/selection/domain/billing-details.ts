import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Ce que l'acheteur saisit, tel que la route le reçoit ; les champs vides valent absents. */
export interface BillingDetailsInput {
  readonly line1: string;
  readonly line2?: string | null | undefined;
  readonly postalCode: string;
  readonly city: string;
  /** ISO 3166-1 alpha-2 (`FR`). */
  readonly countryCode: string;
  readonly companyName?: string | null | undefined;
  readonly siren?: string | null | undefined;
  readonly vatNumber?: string | null | undefined;
}

/** La forme rangée : exactement ce que la colonne `selection.billing` garde. */
export interface BillingDetailsState {
  readonly line1: string;
  readonly line2: string | null;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  readonly companyName: string | null;
  readonly siren: string | null;
  readonly vatNumber: string | null;
}

const MAX_LINE = 120;
const MAX_POSTAL_CODE = 16;
const MAX_CITY = 80;
const MAX_COMPANY = 120;
/** Un SIREN ou un numéro de TVA saisi avec ses espaces (`552 100 554`). */
const MAX_SPACED_SIREN = 12;
const MAX_SPACED_VAT = 24;
const COUNTRY_CODE = /^[A-Z]{2}$/u;
const SIREN = /^\d{9}$/u;
const VAT_NUMBER = /^[A-Z]{2}[A-Z0-9]{2,13}$/u;

/** Une adresse de facturation que la facture ne pourrait pas porter. */
export class InvalidBillingDetailsError extends DomainError {
  constructor(reason: string) {
    super("folie_event.billing.invalid", `Adresse de facturation : ${reason}`);
  }
}

/**
 * **L'adresse de facturation de l'acheteur** (`plan-e5.md`, § 12.5) : chaque
 * achat payant a sa facture, et une facture porte l'adresse et le pays de
 * l'acheteur (EN 16931, BR-10 et BR-11). Un particulier ne donne que
 * l'adresse ; une société donne en plus sa raison sociale et son SIREN, et
 * l'acheteur passe alors `one_off_business`. Le numéro de TVA ne va qu'avec
 * une société. Immuable, auto-validée.
 */
export class BillingDetails {
  private constructor(readonly state: BillingDetailsState) {}

  /** @throws {InvalidBillingDetailsError} un champ vide, trop long ou mal formé. */
  static of(input: BillingDetailsInput): BillingDetails {
    const companyName = optional(input.companyName, MAX_COMPANY, "la raison sociale");
    const siren = optional(input.siren, MAX_SPACED_SIREN, "le SIREN")?.replace(/\s/gu, "");
    const vatNumber = optional(input.vatNumber, MAX_SPACED_VAT, "le numéro de TVA")
      ?.replace(/\s/gu, "")
      .toUpperCase();
    assertCompany(companyName ?? null, siren ?? null, vatNumber ?? null);
    const countryCode = input.countryCode.trim().toUpperCase();
    if (!COUNTRY_CODE.test(countryCode)) {
      throw new InvalidBillingDetailsError(
        "le pays s'écrit en deux lettres (FR, IT, ES…) : corrigez-le avant de payer.",
      );
    }
    return new BillingDetails({
      line1: required(input.line1, MAX_LINE, "l'adresse"),
      line2: optional(input.line2, MAX_LINE, "le complément d'adresse") ?? null,
      postalCode: required(input.postalCode, MAX_POSTAL_CODE, "le code postal"),
      city: required(input.city, MAX_CITY, "la ville"),
      countryCode,
      companyName: companyName ?? null,
      siren: siren ?? null,
      vatNumber: vatNumber ?? null,
    });
  }

  /** Une société : la facture est à son nom, `one_off_business`. */
  get isCompany(): boolean {
    return this.state.companyName !== null;
  }

  /** Les lignes que la facture imprime, le pays en dernier : c'est là que le Factur-X le relit. */
  get addressLines(): readonly string[] {
    const { line1, line2, postalCode, city, countryCode } = this.state;
    return [line1, ...(line2 === null ? [] : [line2]), `${postalCode} ${city}`, countryCode];
  }
}

function required(raw: string, max: number, label: string): string {
  const value = raw.trim();
  if (value === "") {
    throw new InvalidBillingDetailsError(`${label} manque : la facture ne s'émet pas sans elle.`);
  }
  if (value.length > max) {
    throw new InvalidBillingDetailsError(`${label} dépasse ${String(max)} caractères.`);
  }
  return value;
}

function optional(raw: string | null | undefined, max: number, label: string): string | undefined {
  const value = raw?.trim() ?? "";
  if (value === "") {
    return undefined;
  }
  if (value.length > max) {
    throw new InvalidBillingDetailsError(`${label} est trop long.`);
  }
  return value;
}

function assertCompany(company: string | null, siren: string | null, vat: string | null): void {
  if (company === null && (siren !== null || vat !== null)) {
    throw new InvalidBillingDetailsError(
      "un SIREN ou un numéro de TVA va avec une raison sociale : donnez-la, ou retirez-les.",
    );
  }
  if (company !== null && (siren === null || !SIREN.test(siren))) {
    throw new InvalidBillingDetailsError(
      "une facture à une société porte son SIREN, neuf chiffres : donnez-le, ou retirez la raison sociale pour une facture à votre nom.",
    );
  }
  if (vat !== null && !VAT_NUMBER.test(vat)) {
    throw new InvalidBillingDetailsError(
      "le numéro de TVA s'écrit avec le code du pays puis ses chiffres (FR12345678901).",
    );
  }
}
