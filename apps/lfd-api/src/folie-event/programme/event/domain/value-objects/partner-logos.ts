import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

export const MAX_PARTNER_LOGOS = 12;
const MAX_NAME = 80;
const MAX_WEBSITE = 300;

export class InvalidPartnerLogosError extends DomainError {
  constructor(reason: string) {
    super("folie_event.event.partner_logos_invalid", reason);
  }
}

/**
 * **Un partenaire tel qu'une soirée l'affiche** : son nom, son logo de la
 * médiathèque, son site. Ce n'est pas la fiche d'une société : rien ne le relie
 * d'une soirée à l'autre.
 */
export interface PartnerLogo {
  readonly name: string;
  /** `null` : le nom seul s'affiche. */
  readonly logoUrl: string | null;
  readonly website: string | null;
}

/** @throws {InvalidPartnerLogosError} trop de partenaires, deux fois le même nom, un nom vide ou trop long, un site qui n'est pas en `https`. */
export function checkedPartnerLogos(inputs: readonly PartnerLogo[]): readonly PartnerLogo[] {
  if (inputs.length > MAX_PARTNER_LOGOS) {
    throw new InvalidPartnerLogosError(
      `Une soirée affiche ${String(MAX_PARTNER_LOGOS)} partenaires au plus : retirez-en.`,
    );
  }
  const logos = inputs.map((input) => ({
    name: checkedName(input.name),
    logoUrl: filled(input.logoUrl),
    website: checkedWebsite(filled(input.website)),
  }));
  const names = logos.map(({ name }) => name.toLocaleLowerCase("fr"));
  const twice = logos.find((_, i) => names.indexOf(names[i] ?? "") !== i);
  if (twice !== undefined) {
    throw new InvalidPartnerLogosError(`« ${twice.name} » y est deux fois : gardez-en un.`);
  }
  return logos;
}

/** « Ricard (https://ricard.com), sans logo » : pour le journal. */
export function sayPartnerLogo({ name, logoUrl, website }: PartnerLogo): string {
  return `${name}${website === null ? "" : ` (${website})`}${logoUrl === null ? ", sans logo" : ""}`;
}

export function samePartnerLogos(a: readonly PartnerLogo[], b: readonly PartnerLogo[]): boolean {
  return (
    a.length === b.length &&
    a.every((logo, i) => {
      const other = b[i];
      return (
        logo.name === other?.name &&
        logo.logoUrl === other.logoUrl &&
        logo.website === other.website
      );
    })
  );
}

function filled(value: string | null): string | null {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
}

function checkedName(value: string): string {
  const name = value.trim();
  if (name === "" || name.length > MAX_NAME) {
    throw new InvalidPartnerLogosError(
      `Donnez le nom de chaque partenaire, en ${String(MAX_NAME)} caractères au plus.`,
    );
  }
  return name;
}

/** Le lien s'ouvre depuis notre page : `https` seulement, jamais `javascript:` ni un identifiant dans l'adresse. */
function checkedWebsite(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const url = URL.canParse(value) ? new URL(value) : null;
  if (
    url === null ||
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    value.length > MAX_WEBSITE
  ) {
    throw new InvalidPartnerLogosError(
      `« ${value} » n'est pas l'adresse d'un site : elle commence par https:// (exemple : https://partenaire.fr).`,
    );
  }
  return url.href;
}
