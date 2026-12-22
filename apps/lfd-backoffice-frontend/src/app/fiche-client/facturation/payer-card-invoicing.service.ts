import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  PayerCardInvoicingView,
  SetPayerCardInvoicingPayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';

const BASE = `${B2B_API_BASE}/admin/accounting/legal-entities`;

/**
 * **La facture des paiements par carte d'un payeur** — une par commande, ou
 * regroupée par période de son mode — chez une entité émettrice
 * (`documentation/comptabilite/facturation/plan-facture-carte-regroupee.md`,
 * § 3.2, § 3.6).
 *
 * Transport pur : la date d'effet est posée par le serveur. Un refus — un
 * client public, un changement de mode programmé, un site facturé chez un
 * autre — revient avec les mots du serveur.
 */
@Injectable({ providedIn: 'root' })
export class PayerCardInvoicingService {
  private readonly http = inject(HttpClient);

  async get(legalEntityId: string, companyId: string): Promise<PayerCardInvoicingView> {
    return firstValueFrom(
      this.http.get<PayerCardInvoicingView>(this.url(legalEntityId, companyId)),
    );
  }

  async set(
    legalEntityId: string,
    companyId: string,
    payload: SetPayerCardInvoicingPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(this.url(legalEntityId, companyId), payload));
  }

  async cancelScheduled(legalEntityId: string, companyId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.url(legalEntityId, companyId)}/scheduled`));
  }

  private url(legalEntityId: string, companyId: string): string {
    return `${BASE}/${encodeURIComponent(legalEntityId)}/payers/${encodeURIComponent(companyId)}/card-invoicing`;
  }
}
