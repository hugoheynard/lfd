import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DraftFolieShopPurchaseProposalPayload,
  FolieShopCategoryPlanningView,
  FolieShopCreatedView,
  FolieShopForecastsView,
  FolieShopPurchaseProposalView,
  FolieShopSizeWeight,
  SetFolieShopPurchaseCoveragePayload,
  SetFolieShopSizeCurvePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { segment } from '../../../data/folie-shop-api';
import { PURCHASING_BASE } from '../../data/purchasing-api';

const FORECASTS = `${PURCHASING_BASE}/forecasts`;
const PROPOSALS = `${PURCHASING_BASE}/proposals`;
const SETTINGS = `${PURCHASING_BASE}/planning-settings`;

/** Le plus d'articles par brouillon (`SKUS_MAX` du serveur, vérifié le 2026-12-16). */
export const PROPOSAL_SKUS_MAX = 200;

function categoryPath(categoryId: string): string {
  return `${SETTINGS}/categories/${segment(categoryId)}`;
}

/**
 * **Prévoir et proposer** (`plan-stock.md`, § 10.3) : les prévisions, les
 * propositions de commande et leurs réglages, sous `folie_shop_purchasing`.
 * Tout se recalcule à chaque lecture ; seul le brouillon porte une clé
 * d'intention.
 */
@Injectable({ providedIn: 'root' })
export class PlanningService {
  private readonly http = inject(HttpClient);

  /** @param categoryId `null` : toutes les catégories. */
  async forecasts(
    categoryId: string | null,
    page: { readonly offset: number; readonly limit: number },
  ): Promise<FolieShopForecastsView> {
    const params: Record<string, string | number> =
      categoryId === null ? { ...page } : { ...page, categoryId };
    return firstValueFrom(this.http.get<FolieShopForecastsView>(FORECASTS, { params }));
  }

  /** @param seasonId `null` : les permanents. */
  async proposals(seasonId: string | null): Promise<FolieShopPurchaseProposalView> {
    const params: Record<string, string> = seasonId === null ? {} : { seasonId };
    return firstValueFrom(this.http.get<FolieShopPurchaseProposalView>(PROPOSALS, { params }));
  }

  /** Rend le brouillon de commande, aux quantités que le serveur vient de recalculer. */
  async draft(
    payload: DraftFolieShopPurchaseProposalPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(`${PROPOSALS}/draft`, payload, intentOptions(intentKey)),
    );
  }

  /** Les seules catégories qui ont un réglage. */
  async settings(): Promise<readonly FolieShopCategoryPlanningView[]> {
    return firstValueFrom(this.http.get<readonly FolieShopCategoryPlanningView[]>(SETTINGS));
  }

  async setCoverage(categoryId: string, weeks: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${categoryPath(categoryId)}/coverage`, {
        weeks,
      } satisfies SetFolieShopPurchaseCoveragePayload),
    );
  }

  async withdrawCoverage(categoryId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${categoryPath(categoryId)}/coverage/withdraw`, {}));
  }

  async setSizeCurve(categoryId: string, weights: readonly FolieShopSizeWeight[]): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${categoryPath(categoryId)}/size-curve`, {
        weights,
      } satisfies SetFolieShopSizeCurvePayload),
    );
  }

  async withdrawSizeCurve(categoryId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${categoryPath(categoryId)}/size-curve/withdraw`, {}),
    );
  }
}
