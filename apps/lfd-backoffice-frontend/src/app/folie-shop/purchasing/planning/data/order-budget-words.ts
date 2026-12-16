import type {
  AcceptFolieShopOrderBudgetPayload,
  FolieShopOrderBudgetLineView,
  FolieShopOrderBudgetView,
  FolieShopUncountedAmount,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

import { minorUnitsLabel } from '../../data/minor-units';
import { knownName } from './planning-words';

type Line = FolieShopOrderBudgetLineView;

/** Les décimales de chaque devise ; une devise qui manque ne s'écrit pas. */
export type Exponents = ReadonlyMap<string, number>;

/** Une commande qui dépasse, ou dont on ne sait pas si elle dépasse, demande un accord. */
export function needsAcceptance({ verdict }: Line): boolean {
  return verdict === 'exceeded' || verdict === 'unknown';
}

/** « Sans catégorie » : le catalogue ne connaît plus ces articles. */
export function budgetLineName({ categoryId, categoryName }: Line): string {
  return categoryId === null ? 'Sans catégorie' : knownName(categoryName);
}

/** Des montants qu'on ne sait pas convertir, chacun dans sa devise. */
export function uncountedLabel(
  amounts: readonly FolieShopUncountedAmount[],
  exponents: Exponents,
): string {
  return amounts
    .map(({ currencyCode, amountMinor }) => {
      const exponent = exponents.get(currencyCode);
      return exponent === undefined
        ? currencyCode
        : minorUnitsLabel(amountMinor, exponent, currencyCode);
    })
    .join(', ');
}

/** Ce que la commande fait au budget de la catégorie, en une phrase. */
export function verdictLabel(line: Line, exponents: Exponents): string {
  const missing = uncountedLabel(line.uncounted, exponents);
  switch (line.verdict) {
    case 'within':
      return 'Dans le budget';
    case 'no_budget':
      return 'Pas de budget posé';
    case 'exceeded':
      return line.overrunCents === null
        ? `Dépasse déjà, sans compter ${missing} : il manque le taux`
        : `Dépasse de ${formatCents(line.overrunCents)}`;
    case 'unknown':
      return `On ne sait pas : il manque le taux pour ${missing}`;
  }
}

/** Ce que l'écran montrait, catégorie par catégorie : l'accord ne vaut que pour ça. */
export function seenOf(budget: FolieShopOrderBudgetView): AcceptFolieShopOrderBudgetPayload {
  return {
    seen: budget.categories.filter(needsAcceptance).flatMap((line) =>
      line.categoryId === null || line.budgetCents === null
        ? []
        : [
            {
              categoryId: line.categoryId,
              budgetCents: line.budgetCents,
              overrunCents: line.overrunCents,
              countedCents: line.engagedCents + line.receivedCents + line.orderCents,
              uncounted: line.uncounted.map(({ currencyCode, amountMinor }) => ({
                currencyCode,
                amountMinor,
              })),
            },
          ],
    ),
  };
}
