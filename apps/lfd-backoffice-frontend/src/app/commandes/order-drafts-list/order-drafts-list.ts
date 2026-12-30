import { isExactWindow } from '@lfd/contracts';
import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import type { PickupAddressView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import { formatCents, formatOrderDate } from '@lfd/b2b-ui/order';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowCardDirective,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { fulfillmentModeOf } from '../../shared/logistics-colors/fulfillment-mode';
import type { LogisticsCategory } from '../../shared/logistics-colors/logistics-category';
import { LogisticsSwatch } from '../../shared/logistics-colors/logistics-swatch/logistics-swatch';
import { COUNTER_ORDER_ENTRY_LINK } from '../nouvelle-commande/order-entry-origin';
import { orderEntryParams } from '../nouvelle-commande/order-entry-return';
import {
  OrderDraftBoardService,
  type DraftClientele,
  type OrderDraftRow,
} from '../order-draft-board.service';

type LoadState = 'loading' | 'ready' | 'error';

/** L'heure d'enregistrement, à l'heure de Paris — quel que soit le fuseau du poste. */
const PARIS_TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

/** Le plus récent d'abord : c'est l'ordre que le serveur rend. */
const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'savedAt', label: 'Enregistré le', width: '9rem' },
  { key: 'fulfillmentDay', label: 'Pour le', width: '9rem' },
  { key: 'mode', label: 'Mode', width: '12rem' },
  { key: 'clientele', label: 'Type', width: '7rem' },
  { key: 'customerName', label: 'Client' },
  { key: 'itemCount', label: 'Articles', width: '6rem', align: 'right' },
  { key: 'total', label: 'Total estimé', width: '8rem', align: 'right' },
  { key: 'savedByName', label: 'Par', width: '14rem' },
  { key: 'actions', label: 'Actions', width: '9rem' },
];

const EMPTY: FoldTableEmpty = {
  title: 'Aucun brouillon',
  subtitle: 'Une saisie mise de côté par « Enregistrer le brouillon » se retrouve ici.',
};

/** La clientèle, dans les mots de la liste des commandes. */
const CLIENTELE_LABELS: Readonly<Record<DraftClientele, string>> = {
  pro: 'Pro',
  particular: 'Particulier',
};

/** Ce qui n'a pas pu être lu, quand le reste est à l'écran. */
const MISSING_LABELS: Readonly<Record<DraftClientele, string>> = {
  pro: 'Les brouillons des pros n’ont pas pu être lus ; ils sont intacts.',
  particular: 'Les brouillons des particuliers n’ont pas pu être lus ; ils sont intacts.',
};

/** Où la saisie ramène une fois finie : cet onglet-ci. */
const DRAFTS_ORIGIN = '/commandes?view=drafts';

/**
 * **Les saisies mises de côté**, un brouillon par compte ou par personne,
 * pros et particuliers mêlés, les plus récents d'abord (décidé par Hugo le 2026-11-21) : on les retrouve depuis la liste
 * des commandes, sans passer par le comptoir ni se souvenir du client.
 *
 * Une ligne rouvre la saisie du client, qui reprend le brouillon d'elle-même,
 * et y ramène quand elle est finie.
 */
@Component({
  selector: 'app-order-drafts-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowCardDirective,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    LogisticsSwatch,
    NgTemplateOutlet,
  ],
  templateUrl: './order-drafts-list.html',
  styleUrl: './order-drafts-list.scss',
})
export class OrderDraftsList {
  private readonly drafts = inject(OrderDraftBoardService);
  private readonly router = inject(Router);
  private readonly pickupsService = inject(PickupAddressesService);

  /** Un brouillon vient d'être jeté : la page relit sa pastille. */
  readonly dropped = output<void>();

  /** La clé du brouillon qu'on jette, le temps de l'appel. */
  protected readonly dropping = signal<string | null>(null);
  protected readonly dropError = signal<string | null>(null);

  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly OrderDraftRow[]>([]);
  /** Ce qui manque à la liste, dit au-dessus d'elle. */
  protected readonly missing = signal<readonly string[]>([]);
  /** Les points de retrait, pour nommer celui d'un brouillon. */
  private readonly pickups = signal<readonly PickupAddressView[]>([]);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    // Sans les points, le mode dit « Retrait » sans son nom : la liste reste.
    void this.pickupsService.list().then(
      (pickups) => this.pickups.set(pickups),
      () => this.pickups.set([]),
    );
    try {
      const { rows, missing } = await this.drafts.read();
      this.rows.set(rows);
      this.missing.set(missing.map((clientele) => MISSING_LABELS[clientele]));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected readonly columns = COLUMNS;
  protected readonly empty = EMPTY;
  protected readonly rowKey = (draft: OrderDraftRow): string => draft.key;

  protected date(draft: OrderDraftRow): string {
    return formatOrderDate(draft.savedAt);
  }

  protected time(draft: OrderDraftRow): string {
    return PARIS_TIME.format(new Date(draft.savedAt));
  }

  /** Le jour demandé, et le créneau dessous ; `null` tant qu'il n'est pas choisi. */
  protected day(draft: OrderDraftRow): string | null {
    const day = draft.content?.requestedDeliveryDate ?? null;
    return day === null ? null : formatOrderDate(day);
  }

  protected window(draft: OrderDraftRow): string | null {
    const window = draft.content?.requestedWindow ?? null;
    if (window === null) {
      return null;
    }
    if (isExactWindow(window)) {
      return `à ${window.end} précises`;
    }
    return window.start === null ? `avant ${window.end}` : `${window.start} – ${window.end}`;
  }

  /** Le mode, à la teinte des autres listes ; `null` si le contenu ne se relit plus. */
  protected mode(draft: OrderDraftRow): LogisticsCategory | null {
    const content = draft.content;
    if (content === null) {
      return null;
    }
    const point = this.pickups().find((pickup) => pickup.id === content.pickupAddressId);
    return fulfillmentModeOf(
      { fulfillmentMethod: content.fulfillmentMethod, pickupLabel: point?.label ?? null },
      [],
    );
  }

  protected clientele(draft: OrderDraftRow): string {
    return CLIENTELE_LABELS[draft.clientele];
  }

  /** Le total affiché à l'enregistrement, HT ou TTC selon le client ; `null` s'il n'a pas été gardé. */
  protected total(draft: OrderDraftRow): string | null {
    if (draft.totalCents === null) {
      return null;
    }
    return `${formatCents(draft.totalCents)} ${draft.clientele === 'pro' ? 'HT' : 'TTC'}`;
  }

  /** Le brouillon est partagé : la confirmation nomme le client avant de l'effacer. */
  protected dropMessage(draft: OrderDraftRow): string {
    return `Le brouillon de ${draft.customerName} sera effacé pour toute l’équipe. On ne pourra pas le retrouver.`;
  }

  protected async drop(draft: OrderDraftRow): Promise<void> {
    this.dropping.set(draft.key);
    this.dropError.set(null);
    try {
      await this.drafts.discard(draft);
      this.rows.update((rows) => rows.filter((row) => row.key !== draft.key));
      this.dropped.emit();
    } catch (error: unknown) {
      this.dropError.set(
        httpErrorMessage(error, `Le brouillon de ${draft.customerName} n’a pas pu être jeté.`),
      );
    } finally {
      this.dropping.set(null);
    }
  }

  protected resume(draft: OrderDraftRow): void {
    const params = orderEntryParams(DRAFTS_ORIGIN);
    void (draft.clientele === 'pro'
      ? this.router.navigate([COUNTER_ORDER_ENTRY_LINK, draft.customerId], { queryParams: params })
      : this.router.navigate([COUNTER_ORDER_ENTRY_LINK, 'particulier'], {
          queryParams: { ...params, brouillon: draft.customerId },
        }));
  }
}
