import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { VatRatePayload, VatRateView } from '@lfd/pim-contracts';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../../data/api';
import type { VatRate } from '../../data/models';
import type { CreatedIdResponse } from '@lfd/contracts';

export interface VatRateInput {
  readonly name: string;
  readonly description?: string | undefined;
  readonly percent: number;
}

/**
 * Accès **réel** aux taux de TVA — parle au backend (`vat-rates`).
 * Un taux, c'est un nom et un pourcentage : le front n'envoie aucun vocabulaire
 * de canal. Remplace la branche LocalDb.
 */
@Injectable({ providedIn: 'root' })
export class VatRateHttpApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  async list(): Promise<VatRate[]> {
    const rows = await firstValueFrom(this.http.get<VatRateView[]>(this.url('')));
    return rows.map((row) => ({ ...row }));
  }

  create(input: VatRateInput): Promise<CreatedIdResponse> {
    const body: VatRatePayload = this.body(input);
    return firstValueFrom(this.http.post<CreatedIdResponse>(this.url(''), body));
  }

  async update(id: string, input: VatRateInput): Promise<void> {
    const body: VatRatePayload = this.body(input);
    await firstValueFrom(this.http.put<void>(this.url(id), body));
  }

  /** La route garde son `DELETE` : un taux ne se supprime plus, il s'archive. */
  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(id)));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url(`${id}/restore`), {}));
  }

  private body(input: VatRateInput): VatRatePayload {
    return {
      name: input.name,
      percent: input.percent,
      ...(input.description === undefined ? {} : { description: input.description }),
    };
  }

  private url(path: string): string {
    return path === '' ? `${this.base}/vat-rates` : `${this.base}/vat-rates/${path}`;
  }
}
