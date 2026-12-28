import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CreateEventSupplierPayload,
  EventArticleView,
  EventSupplierCreated,
  EventSupplierView,
  ReviseEventSupplierPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const SUPPLIERS_BASE = `${B2B_API_BASE}/admin/event-suppliers`;
const ARTICLES_BASE = `${B2B_API_BASE}/admin/event-articles`;

function supplierPath(supplierId: string): string {
  return `${SUPPLIERS_BASE}/${encodeURIComponent(supplierId)}`;
}

/**
 * **Qui fournit les événements, et avec quels produits**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 3), sous la ressource
 * `events`.
 */
@Injectable({ providedIn: 'root' })
export class EventSuppliersService {
  private readonly http = inject(HttpClient);

  /** Tous les fournisseurs, archivés compris. */
  async list(): Promise<readonly EventSupplierView[]> {
    return firstValueFrom(this.http.get<readonly EventSupplierView[]>(SUPPLIERS_BASE));
  }

  /** Les produits du catalogue qu'une ligne peut nommer. */
  async articles(): Promise<readonly EventArticleView[]> {
    return firstValueFrom(this.http.get<readonly EventArticleView[]>(ARTICLES_BASE));
  }

  /** Sous la clé du geste : un double clic n'en crée qu'un. */
  async create(
    payload: CreateEventSupplierPayload,
    intentKey: string,
  ): Promise<EventSupplierCreated> {
    return firstValueFrom(
      this.http.post<EventSupplierCreated>(SUPPLIERS_BASE, payload, intentOptions(intentKey)),
    );
  }

  /** Le nom et le compte : l'ensemble remplace le précédent. */
  async revise(supplierId: string, payload: ReviseEventSupplierPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(supplierPath(supplierId), payload));
  }

  /** Archive : les lignes qui le nomment le gardent. */
  async archive(supplierId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(supplierPath(supplierId)));
  }

  async restore(supplierId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${supplierPath(supplierId)}/restore`, {}));
  }
}
