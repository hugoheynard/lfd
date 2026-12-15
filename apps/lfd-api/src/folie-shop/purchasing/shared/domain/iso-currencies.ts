/**
 * **Les devises ISO 4217 qu'un fournisseur peut facturer**, par code, avec
 * leur exposant : le nombre de chiffres de l'unité mineure (2 pour le dollar
 * et le yuan, 0 pour le yen, 3 pour le dinar tunisien). Un prix « en unité
 * mineure » est un entier dans cet exposant (`plan-stock.md`, § 4.6).
 *
 * Une liste fermée plutôt que la norme entière : une devise absente est
 * refusée, parce qu'un exposant deviné ferait d'un prix en yens un prix cent
 * fois trop petit. Une devise neuve s'ajoute ici, avec l'exposant de la norme.
 */
export const ISO_CURRENCY_EXPONENTS: Readonly<Record<string, number>> = {
  AED: 2,
  AUD: 2,
  BDT: 2,
  BGN: 2,
  BRL: 2,
  CAD: 2,
  CHF: 2,
  CNY: 2,
  CZK: 2,
  DKK: 2,
  EGP: 2,
  EUR: 2,
  GBP: 2,
  HKD: 2,
  HUF: 2,
  IDR: 2,
  ILS: 2,
  INR: 2,
  JPY: 0,
  KHR: 2,
  KRW: 0,
  LKR: 2,
  MAD: 2,
  MXN: 2,
  MYR: 2,
  NOK: 2,
  NZD: 2,
  PEN: 2,
  PHP: 2,
  PKR: 2,
  PLN: 2,
  RON: 2,
  SEK: 2,
  SGD: 2,
  THB: 2,
  TND: 3,
  TRY: 2,
  TWD: 2,
  USD: 2,
  VND: 0,
  ZAR: 2,
};
