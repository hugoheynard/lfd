import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DraftFolieShopReplenishmentPayload,
  FolieShopCreatedView,
  FolieShopReplenishmentProposalView,
  FolieShopReplenishmentRuleView,
  SetFolieShopProductReplenishmentPayload,
  SetFolieShopReplenishmentRulesPayload,
  WithdrawFolieShopReplenishmentRulesPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE } from '../../../data/folie-shop-api';

const RULES = `${FOLIE_SHOP_ADMIN_BASE}/stock/replenishment-rules`;
const PROPOSALS = `${FOLIE_SHOP_ADMIN_BASE}/stock/replenishment-proposals`;

/** Le plus d'articles par envoi (`SKUS_MAX` du serveur, vérifié le 2026-12-16). */
export const RULES_MAX = 200;

/**
 * **Le réassort** (`documentation/folie-shop/plan-stock.md`, § 10.1), sous le
 * droit `folie_shop_stock`. Les seuils posent un état : un renvoi n'écrit rien
 * de plus. Seul le brouillon porte une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class ReplenishmentService {
  private readonly http = inject(HttpClient);

  async rules(locationId: string): Promise<readonly FolieShopReplenishmentRuleView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopReplenishmentRuleView[]>(RULES, { params: { locationId } }),
    );
  }

  async setRules(payload: SetFolieShopReplenishmentRulesPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(RULES, payload));
  }

  /** Le même seuil pour chaque déclinaison active. */
  async setForProduct(payload: SetFolieShopProductReplenishmentPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${RULES}/product`, payload));
  }

  async withdraw(payload: WithdrawFolieShopReplenishmentRulesPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${RULES}/withdraw`, payload));
  }

  /** Recalculées à chaque lecture. */
  async proposals(): Promise<FolieShopReplenishmentProposalView> {
    return firstValueFrom(this.http.get<FolieShopReplenishmentProposalView>(PROPOSALS));
  }

  /** Rend le brouillon de transfert, aux quantités que le serveur vient de recalculer. */
  async draft(
    payload: DraftFolieShopReplenishmentPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(`${PROPOSALS}/draft`, payload, intentOptions(intentKey)),
    );
  }
}
