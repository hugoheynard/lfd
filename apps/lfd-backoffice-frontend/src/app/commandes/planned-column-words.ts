import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type { OrderSaleUnit } from '@lfd/contracts';

const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/**
 * « lundi 7 décembre » pour `2026-12-07` : le jour d'une commande planifiée,
 * comme la cloche le dit. Une journée nue n'a pas de fuseau : elle se lit en
 * UTC, pour que le poste ne la décale pas.
 */
export function plannedDayLabel(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

/** Ce que le catalogue dit d'un article : son nom, et s'il se vend au poids. */
export interface PlannedLineItem {
  readonly name: string;
  readonly saleUnit?: OrderSaleUnit;
}

/**
 * « 3 × Croissant » : une ligne d'une commande planifiée. Le nom vient du
 * catalogue du jour ; un article qu'il ne connaît pas (ou un catalogue
 * illisible) se dit par son SKU, jamais par un nom inventé.
 */
export function plannedLineSentence(
  line: { readonly sku: string; readonly quantity: number },
  item: PlannedLineItem | undefined,
): string {
  return `${saleQuantityLabel(line.quantity, item?.saleUnit)} × ${item?.name ?? line.sku}`;
}
