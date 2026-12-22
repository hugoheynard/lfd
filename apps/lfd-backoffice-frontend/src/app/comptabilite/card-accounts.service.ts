import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CardAccountView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **Les comptes d'encaissement par carte** et les sociétés de chacun, servis
 * par `payment` sous le droit `payment_accounts`. On ne détache pas un compte :
 * il n'y a pas de geste inverse.
 */
@Injectable({ providedIn: 'root' })
export class CardAccountsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/payment/admin/card-accounts`;

  async list(): Promise<readonly CardAccountView[]> {
    return firstValueFrom(this.http.get<readonly CardAccountView[]>(this.base));
  }

  /** Sans effet si le compte encaisse déjà pour cette société. */
  async link(account: string, legalEntityId: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${this.base}/${encodeURIComponent(account)}/entities/${encodeURIComponent(legalEntityId)}`,
        null,
      ),
    );
  }
}
