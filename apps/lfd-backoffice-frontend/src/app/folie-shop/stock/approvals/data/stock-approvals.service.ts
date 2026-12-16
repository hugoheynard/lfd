import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopApprovalThresholdView,
  FolieShopPendingApprovalsView,
  FolieShopStockCountValueView,
  FolieShopWriteOffValueView,
  RefuseFolieShopApprovalPayload,
  SetFolieShopApprovalThresholdPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock-value`;
const APPROVALS = `${BASE}/approvals`;

function countPath(id: string): string {
  return `${BASE}/counts/${segment(id)}`;
}

function writeOffPath(id: string): string {
  return `${BASE}/write-offs/${segment(id)}`;
}

/**
 * **Ce qui attend une deuxième personne** (`plan-stock.md`, § 5.8), sous le
 * droit `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce
 * droit.
 */
@Injectable({ providedIn: 'root' })
export class StockApprovalsService {
  private readonly http = inject(HttpClient);

  async pending(): Promise<FolieShopPendingApprovalsView> {
    return firstValueFrom(this.http.get<FolieShopPendingApprovalsView>(APPROVALS));
  }

  async threshold(): Promise<FolieShopApprovalThresholdView> {
    return firstValueFrom(this.http.get<FolieShopApprovalThresholdView>(`${APPROVALS}/threshold`));
  }

  async setThreshold(amountCents: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${APPROVALS}/threshold`, {
        amountCents,
      } satisfies SetFolieShopApprovalThresholdPayload),
    );
  }

  async count(id: string): Promise<FolieShopStockCountValueView> {
    return firstValueFrom(this.http.get<FolieShopStockCountValueView>(countPath(id)));
  }

  async approveCount(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${countPath(id)}/approve`, {}));
  }

  async sendBackCount(id: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${countPath(id)}/send-back`, {
        reason,
      } satisfies RefuseFolieShopApprovalPayload),
    );
  }

  async writeOff(id: string): Promise<FolieShopWriteOffValueView> {
    return firstValueFrom(this.http.get<FolieShopWriteOffValueView>(writeOffPath(id)));
  }

  async approveWriteOff(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${writeOffPath(id)}/approve`, {}));
  }

  async rejectWriteOff(id: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${writeOffPath(id)}/reject`, {
        reason,
      } satisfies RefuseFolieShopApprovalPayload),
    );
  }
}
