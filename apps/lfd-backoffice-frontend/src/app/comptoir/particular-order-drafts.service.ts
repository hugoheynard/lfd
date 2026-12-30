import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  ParticularOrderDraftPayload,
  ParticularOrderDraftResponse,
  ParticularOrderDraftSummaryView,
  ParticularOrderDraftView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';

const DRAFTS = `${B2B_API_BASE}/admin/counter/particular-order-drafts`;

/**
 * Les **brouillons de commande des particuliers** — un par personne, partagé
 * par l'équipe, la dernière écriture gagne. Ceux des sociétés passent par
 * `OrderDraftsService`.
 */
@Injectable({ providedIn: 'root' })
export class ParticularOrderDraftsService {
  private readonly http = inject(HttpClient);

  /** Les brouillons en attente, le plus récent d'abord, sans leur contenu. */
  list(): Promise<readonly ParticularOrderDraftSummaryView[]> {
    return firstValueFrom(this.http.get<readonly ParticularOrderDraftSummaryView[]>(DRAFTS));
  }

  /** Le brouillon de cette personne, ou `null`. */
  async find(buyerUserId: string): Promise<ParticularOrderDraftView | null> {
    const response = await firstValueFrom(
      this.http.get<ParticularOrderDraftResponse>(urlOf(buyerUserId)),
    );
    return response.draft;
  }

  /** Met la saisie de côté : remplace l'unique brouillon de la personne. */
  async save(buyerUserId: string, payload: ParticularOrderDraftPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(urlOf(buyerUserId), payload));
  }

  /** Jette le brouillon. Idempotent côté serveur. */
  async discard(buyerUserId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(urlOf(buyerUserId)));
  }
}

function urlOf(buyerUserId: string): string {
  return `${DRAFTS}/${encodeURIComponent(buyerUserId)}`;
}
