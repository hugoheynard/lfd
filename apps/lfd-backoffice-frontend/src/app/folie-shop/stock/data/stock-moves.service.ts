import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopAllocationProposalLineView,
  FolieShopCreatedView,
  MoveFolieShopAllocationPayload,
  MoveFolieShopStockBinsPayload,
  ProposeFolieShopAllocationPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE } from '../../data/folie-shop-api';

const ALLOCATIONS = `${FOLIE_SHOP_ADMIN_BASE}/stock/allocations`;

/**
 * **Les deux gestes qui ne voyagent pas** (`plan-stock.md`, § 5.1, § 5.2) :
 * l'allocation au web, et le rangement. Immédiats, sans brouillon au serveur ;
 * chacun porte sa clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class StockMovesService {
  private readonly http = inject(HttpClient);

  /** Une lecture : les adresses que le serveur propose, rien ne s'écrit. */
  async propose(
    payload: ProposeFolieShopAllocationPayload,
  ): Promise<readonly FolieShopAllocationProposalLineView[]> {
    return firstValueFrom(
      this.http.post<readonly FolieShopAllocationProposalLineView[]>(
        `${ALLOCATIONS}/proposal`,
        payload,
      ),
    );
  }

  async allocate(payload: MoveFolieShopAllocationPayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<FolieShopCreatedView>(ALLOCATIONS, payload, intentOptions(intentKey)),
    );
  }

  async moveBins(payload: MoveFolieShopStockBinsPayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${FOLIE_SHOP_ADMIN_BASE}/stock/bin-moves`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
