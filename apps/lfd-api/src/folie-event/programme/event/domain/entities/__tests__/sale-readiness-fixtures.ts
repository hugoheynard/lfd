import type { SaleReadiness } from "../publishability.js";

/** Une société qui ne peut pas vendre : ni compte qui encaisse, ni CGV. */
export const CANNOT_SELL: SaleReadiness = { cardAccounts: [], salesTermsPublished: false };

/** Des CGV publiées, et ces comptes prêts. */
export const sellingWith = (...cardAccounts: readonly string[]): SaleReadiness => ({
  cardAccounts,
  salesTermsPublished: true,
});
