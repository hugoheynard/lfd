import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddressCrateDeliveryPayload,
  AddressCrateDeliveryView,
  CrateDelivery,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **La récupération de contenant d'une adresse** — la route du commercial,
 * sous `delivery_procedures`, comme la décision à la porte. `null` : aucun
 * contenant à récupérer. Une consigne affichée seulement.
 */
@Injectable({ providedIn: 'root' })
export class AdminDeliveryCrateService {
  private readonly http = inject(HttpClient);

  read(companyId: string, addressId: string): Promise<AddressCrateDeliveryView> {
    return firstValueFrom(this.http.get<AddressCrateDeliveryView>(this.url(companyId, addressId)));
  }

  async set(companyId: string, addressId: string, crate: CrateDelivery | null): Promise<void> {
    const payload: AddressCrateDeliveryPayload = { crate };
    await firstValueFrom(this.http.put<void>(this.url(companyId, addressId), payload));
  }

  private url(companyId: string, addressId: string): string {
    return `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/delivery-addresses/${encodeURIComponent(addressId)}/crate-delivery`;
  }
}
