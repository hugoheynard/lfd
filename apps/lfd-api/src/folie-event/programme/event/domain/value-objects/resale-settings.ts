import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * À quel prix un billet se revend : le prix du moment, le prix que le vendeur a
 * payé, ou un prix libre sans dépasser celui-ci. Des valeurs écrites : elles
 * gardent leur nom.
 */
export const RESALE_PRICES = ["current", "paid", "seller"] as const;
export type ResalePrice = (typeof RESALE_PRICES)[number];

/** Quand un billet en vente se propose : plus de place au tarif, ou toujours. */
export const RESALE_OPENINGS = ["sold_out", "always"] as const;
export type ResaleOpening = (typeof RESALE_OPENINGS)[number];

/** Comment les billets payés d'un événement se revendent (`plan-e6.md`, § 6.1). */
export interface ResaleSettings {
  /** `null` : la revente est fermée. */
  readonly price: ResalePrice | null;
  readonly opens: ResaleOpening;
  /** La revente ferme tant de minutes avant l'ouverture des portes. */
  readonly closesMinutesBefore: number;
  /** Ce que l'organisateur garde sur chaque billet revendu, en centimes. */
  readonly feeCents: number;
}

/** Fermée. Ouverte telle quelle, elle ne concurrence pas nos ventes et ne coûte rien au vendeur. */
export const DEFAULT_RESALE_SETTINGS: ResaleSettings = {
  price: null,
  opens: "sold_out",
  closesMinutesBefore: 120,
  feeCents: 0,
};

/** Un paiement commencé peut durer 45 minutes : il finit avant l'ouverture des portes. */
export const MIN_RESALE_CLOSING_MINUTES = 60;
/** Trente jours. */
export const MAX_RESALE_CLOSING_MINUTES = 43_200;
/** Le prix le plus haut d'un tarif : des frais au-delà n'ont pas de sens. */
export const MAX_RESALE_FEE_CENTS = 10_000_000;

export class InvalidResaleSettingsError extends DomainError {
  constructor(reason: string) {
    super("folie_event.event.resale_invalid", reason);
  }
}

/**
 * @throws {InvalidResaleSettingsError} une fermeture à moins d'une heure des
 *   portes ou au-delà de trente jours, des frais négatifs ou hors bornes.
 */
export function checkedResaleSettings(settings: ResaleSettings): ResaleSettings {
  const { closesMinutesBefore, feeCents } = settings;
  if (!isWithin(closesMinutesBefore, MIN_RESALE_CLOSING_MINUTES, MAX_RESALE_CLOSING_MINUTES)) {
    throw new InvalidResaleSettingsError(
      "La revente ferme au moins une heure avant l'ouverture des portes, et trente jours au plus : un paiement commencé juste avant doit pouvoir finir.",
    );
  }
  if (!isWithin(feeCents, 0, MAX_RESALE_FEE_CENTS)) {
    throw new InvalidResaleSettingsError(
      "Les frais gardés sur une revente vont de 0 à 100 000 €, au centime près.",
    );
  }
  return settings;
}

export function sameResaleSettings(a: ResaleSettings, b: ResaleSettings): boolean {
  return (
    a.price === b.price &&
    a.opens === b.opens &&
    a.closesMinutesBefore === b.closesMinutesBefore &&
    a.feeCents === b.feeCents
  );
}

function isWithin(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

const MINUTE_MS = 60_000;

/** L'instant où la revente ferme : avant l'ouverture des portes, jamais après. */
export function resaleClosesAt(settings: ResaleSettings, doorsAt: Date): Date {
  return new Date(doorsAt.getTime() - settings.closesMinutesBefore * MINUTE_MS);
}

/** Fermée par l'équipe, ou l'heure passée. `doorsAt` : `null`, la séance n'existe plus. */
export function isResaleOver(settings: ResaleSettings, doorsAt: Date | null, at: Date): boolean {
  return (
    settings.price === null ||
    doorsAt === null ||
    at.getTime() >= resaleClosesAt(settings, doorsAt).getTime()
  );
}

/**
 * Les billets en revente de ce tarif se proposent-ils ? Par défaut, seulement
 * quand nous n'avons plus de place à y vendre, à la séance ou au quota.
 *
 * @param typeLeft `null` : le tarif n'a pas de quota.
 */
export function isResaleOffered(
  { opens }: ResaleSettings,
  sessionLeft: number,
  typeLeft: number | null,
): boolean {
  return opens === "always" || sessionLeft <= 0 || (typeLeft !== null && typeLeft <= 0);
}
