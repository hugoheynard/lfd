import { InvalidGiftWindowError } from "../errors/gift-offer-errors.js";

/** Quand l'offre court : début compris, fin exclue ; `endsAt` à `null` = sans fin. */
export interface GiftWindow {
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

/** @throws {InvalidGiftWindowError} la fin ne suit pas le début, ou une date illisible. */
export function giftWindow(startsAt: Date, endsAt: Date | null): GiftWindow {
  const start = startsAt.getTime();
  const end = endsAt === null ? null : endsAt.getTime();
  if (Number.isNaN(start) || (end !== null && !(end > start))) {
    throw new InvalidGiftWindowError();
  }
  return { startsAt, endsAt };
}
