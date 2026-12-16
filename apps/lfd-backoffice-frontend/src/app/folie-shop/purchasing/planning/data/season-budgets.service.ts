import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AcceptFolieShopOrderBudgetPayload,
  FolieShopOrderBudgetView,
  FolieShopSeasonBudgetView,
  SetFolieShopPlanRatePayload,
  SetFolieShopSeasonBudgetPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { segment } from '../../../data/folie-shop-api';
import { PURCHASING_BASE } from '../../data/purchasing-api';

const BUDGETS = `${PURCHASING_BASE}/season-budgets`;

/**
 * **Le budget d'achat** (`plan-stock.md`, § 10.3 bis). Que des montants, sous le
 * droit `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce
 * droit.
 */
@Injectable({ providedIn: 'root' })
export class SeasonBudgetsService {
  private readonly http = inject(HttpClient);

  async one(seasonId: string): Promise<FolieShopSeasonBudgetView> {
    return firstValueFrom(
      this.http.get<FolieShopSeasonBudgetView>(`${BUDGETS}/${segment(seasonId)}`),
    );
  }

  /** `null` retire le budget : la catégorie n'en a plus, elle n'en a pas zéro. */
  async setBudget(seasonId: string, categoryId: string, budgetCents: number | null): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${BUDGETS}/${segment(seasonId)}/categories/${segment(categoryId)}`, {
        budgetCents,
      } satisfies SetFolieShopSeasonBudgetPayload),
    );
  }

  /** @param perEuro combien d'unités de la devise valent un euro ; `null` retire le taux. */
  async setRate(seasonId: string, currencyCode: string, perEuro: string | null): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${BUDGETS}/${segment(seasonId)}/rates/${segment(currencyCode)}`, {
        perEuro,
      } satisfies SetFolieShopPlanRatePayload),
    );
  }

  /** Ce que cette commande fait au budget de sa saison. */
  async ofOrder(orderId: string): Promise<FolieShopOrderBudgetView> {
    return firstValueFrom(
      this.http.get<FolieShopOrderBudgetView>(`${BUDGETS}/orders/${segment(orderId)}`),
    );
  }

  /** Accepte le dépassement tel que l'écran l'a montré. */
  async accept(
    orderId: string,
    payload: AcceptFolieShopOrderBudgetPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${BUDGETS}/orders/${segment(orderId)}/accept`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
