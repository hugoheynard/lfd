import type { AdminOpenShopCartLineView, AdminOpenShopCartView } from '@lfd/contracts';

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;
/** Combien de lignes le résumé nomme avant de dire « et N autres ». */
const SUMMARY_LINES = 2;

/** Le libellé d'une ligne : son nom, ou son SKU quand le nom n'est plus connu. */
export function cartLineLabel(line: AdminOpenShopCartLineView): string {
  return line.name ?? line.sku;
}

/** « 5 × Quiche lorraine ». */
export function cartLineText(line: AdminOpenShopCartLineView): string {
  return `${line.quantity} × ${cartLineLabel(line)}`;
}

/** Les premières lignes, puis le reste compté : « 5 × Quiche, 2 × Tarte et 3 autres ». */
export function cartSummary(cart: AdminOpenShopCartView): string {
  const shown = cart.lines.slice(0, SUMMARY_LINES).map(cartLineText).join(', ');
  const rest = cart.lines.length - SUMMARY_LINES;
  if (rest <= 0) {
    return shown;
  }
  return `${shown} et ${rest} ${rest === 1 ? 'autre' : 'autres'}`;
}

/**
 * Le total des pièces du panier. Une ligne au poids n'y compte pas : des
 * grammes ne s'additionnent pas à des pièces — la règle de `missingSummary`
 * (`handover-shop/handover-queue.ts`, vérifié le 2026-12-04).
 */
export function cartPieces(cart: AdminOpenShopCartView): number {
  return cart.lines
    .filter((line) => line.saleUnit !== 'weight')
    .reduce((sum, line) => sum + line.quantity, 0);
}

/** « il y a 3 min », « il y a 2 h », « il y a 4 j » — depuis le dernier enregistrement. */
export function savedAgo(savedAt: string, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - Date.parse(savedAt)) / MINUTE_MS));
  if (minutes < 1) {
    return "à l'instant";
  }
  if (minutes < HOUR_MINUTES) {
    return `il y a ${minutes} min`;
  }
  const hours = Math.floor(minutes / HOUR_MINUTES);
  if (hours < DAY_HOURS) {
    return `il y a ${hours} h`;
  }
  return `il y a ${Math.floor(hours / DAY_HOURS)} j`;
}
