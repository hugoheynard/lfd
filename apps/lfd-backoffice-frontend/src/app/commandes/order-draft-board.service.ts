import { inject, Injectable } from '@angular/core';
import type { OrderDraftSummaryContent, OrderDraftSummaryView } from '@lfd/contracts';
import type { ParticularOrderDraftSummaryView } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../auth/permissions.store';
import { ParticularOrderDraftsService } from '../comptoir/particular-order-drafts.service';
import { OrderDraftsService } from './order-drafts.service';

/** Pour qui la commande se saisissait. */
export type DraftClientele = 'pro' | 'particular';

/** Un brouillon de l'onglet, d'une société ou d'un particulier. */
export interface OrderDraftRow {
  readonly key: string;
  readonly clientele: DraftClientele;
  /** L'identifiant de la société, ou de la personne. */
  readonly customerId: string;
  readonly customerName: string;
  /** `null` : le contenu ne se relit plus. */
  readonly content: Omit<OrderDraftSummaryContent, 'estimatedPretaxCents'> | null;
  /** Le total affiché à l'enregistrement : HT pour un pro, TTC pour un particulier. */
  readonly totalCents: number | null;
  readonly savedAt: string;
  readonly savedByName: string | null;
}

/** Ce qui a pu être lu ; `missing` nomme la clientèle dont la lecture a échoué. */
export interface OrderDraftBoard {
  readonly rows: readonly OrderDraftRow[];
  readonly missing: readonly DraftClientele[];
}

/**
 * **Tous les brouillons de l'équipe**, sociétés et particuliers mêlés, le plus
 * récent d'abord. Deux lectures, chacune avec son échec : l'une ne cache pas
 * l'autre, et ce qui manque se dit. Ceux des particuliers ne se demandent qu'à
 * qui peut ouvrir leur saisie, sous la surface du comptoir.
 */
@Injectable({ providedIn: 'root' })
export class OrderDraftBoardService {
  private readonly companies = inject(OrderDraftsService);
  private readonly particulars = inject(ParticularOrderDraftsService);
  private readonly permissions = inject(PermissionsStore);

  /** @throws quand une lecture a échoué et qu'il n'y a rien à montrer. */
  async read(): Promise<OrderDraftBoard> {
    const withParticulars =
      this.permissions.can('b2b_counter:read') && this.permissions.can('b2b_place_order:write');
    const [companies, particulars] = await Promise.allSettled([
      this.companies.list(),
      withParticulars ? this.particulars.list() : Promise.resolve([]),
    ]);
    const rows = [
      ...(companies.status === 'fulfilled' ? companies.value.map(companyRow) : []),
      ...(particulars.status === 'fulfilled' ? particulars.value.map(particularRow) : []),
    ];
    const failed = [companies, particulars].find((read) => read.status === 'rejected');
    // Rien à montrer et une lecture en échec : dire « aucun brouillon » mentirait.
    if (failed !== undefined && rows.length === 0) {
      throw failed.reason;
    }
    return {
      rows: rows.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)),
      missing: [
        ...(companies.status === 'rejected' ? (['pro'] as const) : []),
        ...(particulars.status === 'rejected' ? (['particular'] as const) : []),
      ],
    };
  }

  /** Jette ce brouillon, pour toute l'équipe : il ne se retrouve pas. */
  discard(draft: OrderDraftRow): Promise<void> {
    return draft.clientele === 'pro'
      ? this.companies.discard(draft.customerId)
      : this.particulars.discard(draft.customerId);
  }
}

function companyRow(draft: OrderDraftSummaryView): OrderDraftRow {
  return {
    key: `pro:${draft.companyId}`,
    clientele: 'pro',
    customerId: draft.companyId,
    customerName: draft.companyName,
    content: draft.content,
    totalCents: draft.content?.estimatedPretaxCents ?? null,
    savedAt: draft.savedAt,
    savedByName: draft.savedByName,
  };
}

function particularRow(draft: ParticularOrderDraftSummaryView): OrderDraftRow {
  const { person, content } = draft;
  return {
    key: `particular:${person.id}`,
    clientele: 'particular',
    customerId: person.id,
    customerName: `${person.firstName} ${person.lastName}`.trim(),
    content,
    totalCents: content?.estimatedTotalCents ?? null,
    savedAt: draft.savedAt,
    savedByName: draft.savedByName,
  };
}
