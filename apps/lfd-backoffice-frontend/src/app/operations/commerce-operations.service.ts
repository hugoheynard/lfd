import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CommerceOperationAudience,
  CommerceOperationKeyResponse,
  CommerceOperationView,
  EditCommerceOperationPayload,
  PrepareCommerceOperationPayload,
  RescheduleCommerceOperationPayload,
  SetCommerceOperationAudiencePayload,
  SetCommerceOperationSelectionPayload,
  SetCommerceOperationVisibilityPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **Les opérations datées, tenues au commerce** — `/admin/operations`
 * (`documentation/operations-datees/plan-l-operation-passe-au-commerce.md`,
 * lot 3), sous `lfc_operations`.
 *
 * Les écritures (lot 3 bis, sous `lfc_operations:write`) : une section de
 * l'écran = un `PUT`, chacune rend la clé et l'écran relit.
 */
@Injectable({ providedIn: 'root' })
export class CommerceOperationsService {
  private readonly http = inject(HttpClient);

  /** Toutes, archivées comprises. */
  list(): Promise<readonly CommerceOperationView[]> {
    return firstValueFrom(this.http.get<readonly CommerceOperationView[]>(this.url()));
  }

  get(key: string): Promise<CommerceOperationView> {
    return firstValueFrom(this.http.get<CommerceOperationView>(this.url(encodeURIComponent(key))));
  }

  /** Préparer : rend la clé, l'identité qui ne changera plus. */
  prepare(payload: PrepareCommerceOperationPayload): Promise<CommerceOperationKeyResponse> {
    return firstValueFrom(this.http.post<CommerceOperationKeyResponse>(this.url(), payload));
  }

  /** Le nom, le chapeau, l'image — ce que l'encart affiche. */
  editPresentation(
    key: string,
    payload: EditCommerceOperationPayload,
  ): Promise<CommerceOperationKeyResponse> {
    return this.put(key, 'presentation', payload);
  }

  /** Les cinq dates, ensemble. */
  reschedule(
    key: string,
    payload: RescheduleCommerceOperationPayload,
  ): Promise<CommerceOperationKeyResponse> {
    return this.put(key, 'schedule', payload);
  }

  setAudience(
    key: string,
    audience: CommerceOperationAudience,
  ): Promise<CommerceOperationKeyResponse> {
    return this.put(key, 'audience', { audience } satisfies SetCommerceOperationAudiencePayload);
  }

  /** Masquer (`true`) ou afficher — réversible, distinct de l'archivage. */
  setVisibility(key: string, hidden: boolean): Promise<CommerceOperationKeyResponse> {
    return this.put(key, 'visibility', { hidden } satisfies SetCommerceOperationVisibilityPayload);
  }

  /** La sélection ENTIÈRE, dans l'ordre du rayon. */
  setSelection(key: string, skus: readonly string[]): Promise<CommerceOperationKeyResponse> {
    return this.put(key, 'selection', {
      skus: [...skus],
    } satisfies SetCommerceOperationSelectionPayload);
  }

  archive(key: string): Promise<CommerceOperationKeyResponse> {
    return firstValueFrom(
      this.http.put<CommerceOperationKeyResponse>(
        this.url(`${encodeURIComponent(key)}/archive`),
        {},
      ),
    );
  }

  private put(
    key: string,
    section: string,
    body:
      | EditCommerceOperationPayload
      | RescheduleCommerceOperationPayload
      | SetCommerceOperationAudiencePayload
      | SetCommerceOperationVisibilityPayload
      | SetCommerceOperationSelectionPayload,
  ): Promise<CommerceOperationKeyResponse> {
    return firstValueFrom(
      this.http.put<CommerceOperationKeyResponse>(
        this.url(`${encodeURIComponent(key)}/${section}`),
        body,
      ),
    );
  }

  private url(tail?: string): string {
    const root = `${B2B_API_BASE}/admin/operations`;
    return tail === undefined ? root : `${root}/${tail}`;
  }
}
