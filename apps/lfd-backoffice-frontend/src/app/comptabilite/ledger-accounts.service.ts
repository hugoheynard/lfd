import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { AssignLedgerAccountsPayload, LedgerAccountsView } from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const URL = `${B2B_API_BASE}/admin/accounting/ledger-accounts`;

/** **Les codes comptables des clients** : lire `company_finance:read`, figer `:write`. */
@Injectable({ providedIn: 'root' })
export class LedgerAccountsService {
  private readonly http = inject(HttpClient);

  async list(): Promise<LedgerAccountsView> {
    return firstValueFrom(this.http.get<LedgerAccountsView>(URL));
  }

  /** Fige ces codes, tous ou aucun : ils ne changeront plus. */
  async assign(payload: AssignLedgerAccountsPayload, intentKey: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(URL, payload, intentOptions(intentKey)));
  }

  /** La correspondance des codes figés, pour le cabinet. Un refus arrive en `Blob`. */
  async exportCsv(): Promise<Blob> {
    return firstValueFrom(this.http.get(`${URL}/export`, { responseType: 'blob' }));
  }
}
