import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  InHouseMonthValueView,
  InHouseOrderView,
  InHousePointageView,
  InHouseRestaurantView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import {
  gestureConfirmation,
  type GestureOutcome,
} from '../../../commandes/rattrapages/gesture-outcome';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { InHousePointageService } from '../../in-house-pointage.service';
import { day, euros } from '../../invoice-dossier-format';
import { countOf, draftMarksOf, POINTAGE_GAP_LABELS } from '../../pointage-wording';
import { matchesClient } from '../client-search';
import { OrderAdjustmentGestures } from '../../../commandes/rattrapages/order-adjustment-gestures/order-adjustment-gestures';
import { inHouseMonthCsv, inHouseMonthFileName } from '../in-house-csv';
import { shiftMonth } from '../shift-month';
import { saveBlob } from '../../../shared/download/save-blob';
import { openOrderSheet } from '../../../commandes/rattrapages/order-sheet-panel/open-order-sheet';

/** Une commande interne telle que la table l'écrit : le gabarit n'indexe rien. */
export interface InHouseLine {
  readonly order: InHouseOrderView;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly served: string;
  readonly received: string;
  readonly value: string;
  readonly gaps: readonly string[];
  readonly draftMarks: readonly string[];
  /** Le sous-compte qui a commandé, quand ce n'est pas le restaurant. */
  readonly site: string | null;
  readonly pointed: boolean;
  /** Pas encore pointée, et sans écart : une commande qui porte un écart ne se pointe pas. */
  readonly pointable: boolean;
}

/** Un restaurant tel que sa carte l'écrit. */
export interface InHouseCard {
  readonly restaurant: InHouseRestaurantView;
  readonly title: string;
  readonly subtitle: string;
  readonly lines: readonly InHouseLine[];
  readonly pointable: readonly InHouseLine[];
  /** Le total du mois, écrit : HT, TVA par taux, TTC. */
  readonly value: InHouseCardValue;
}

/** Le total du mois d'un restaurant, tel que sa carte l'écrit. */
export interface InHouseCardValue {
  readonly ht: string;
  readonly vat: readonly { readonly label: string; readonly amount: string }[];
  readonly ttc: string;
}

function cardValueOf(value: InHouseMonthValueView): InHouseCardValue {
  return {
    ht: euros(value.htCents),
    vat: value.vatByRate.map((share) => ({
      label: `TVA ${String(share.rate).replace('.', ',')} %`,
      amount: euros(share.vatCents),
    })),
    ttc: euros(value.ttcCents),
  };
}

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'served', label: 'Servie le' },
  { key: 'received', label: 'Remise le' },
  { key: 'order', label: 'Commande' },
  { key: 'value', label: 'Valeur', numeric: true },
  { key: 'gaps', label: 'Écarts' },
  { key: 'pointage', label: 'Pointage' },
  { key: 'actions', label: 'Rattrapages' },
];

/** « mars 2026 ». */
const MONTH_TITLE = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function monthTitle(month: string): string {
  return MONTH_TITLE.format(new Date(`${month}-01T00:00:00.000Z`));
}

function lineOf(order: InHouseOrderView): InHouseLine {
  const site = order.site ?? null;
  return {
    order,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    served: day(order.servedOn),
    received: order.receivedOn === null ? 'pas remise' : day(order.receivedOn),
    value: order.offeredValueCents === null ? '—' : euros(order.offeredValueCents),
    gaps: order.gaps.map((gap) => POINTAGE_GAP_LABELS[gap]),
    draftMarks: draftMarksOf(order.draftGestures),
    site: site === null ? null : (site.tradeName ?? site.legalName),
    pointed: order.pointage !== null,
    pointable: order.pointage === null && order.gaps.length === 0,
  };
}

/** Les cartes des restaurants qui répondent à la recherche, dans l'ordre servi. */
export function inHouseCardsOf(view: InHousePointageView, search: string): readonly InHouseCard[] {
  return view.restaurants
    .filter((restaurant) => matchesClient(search, [restaurant.tradeName, restaurant.legalName]))
    .map((restaurant) => {
      const lines = restaurant.orders.map(lineOf);
      return {
        restaurant,
        title: restaurant.tradeName ?? restaurant.legalName,
        subtitle:
          restaurant.toPoint === 0
            ? 'Tout est pointé'
            : `${countOf(restaurant.toPoint, 'commande à pointer', 'commandes à pointer')}`,
        lines,
        pointable: lines.filter((line) => line.pointable),
        value: cardValueOf(restaurant.monthValue),
      };
    });
}

/**
 * **Commandes › À pointer › Nos restaurants** (voir `commandes-a-zero-et-offertes.md`,
 * § 8) : les commandes de nos restaurants, par mois civil, un restaurant par
 * carte. Pointer, c'est constater que ce qui est parti est parti — sans
 * argent : aucune facture ni prélèvement ne suit. On y pointe, on y dépointe,
 * et les gestes du livré s'y ouvrent (pas « Constater l'annulation »).
 */
@Component({
  selector: 'app-in-house-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    OrderAdjustmentGestures,
  ],
  templateUrl: './in-house-tab.html',
  styleUrl: './in-house-tab.scss',
})
export class InHouseTab {
  private readonly api = inject(InHousePointageService);
  private readonly adjustments = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  readonly search = input('');

  protected readonly columns = COLUMNS;
  protected readonly month = signal(parisToday().slice(0, 7));
  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly view = signal<InHousePointageView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  /** La clé du geste en cours : une commande, ou un restaurant entier. */
  protected readonly busy = signal<string | null>(null);
  protected readonly canPoint = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly cards = computed(() => {
    const view = this.view();
    return view === null ? [] : inHouseCardsOf(view, this.search());
  });
  protected readonly lineKey = (line: InHouseLine): string => line.orderId;

  constructor() {
    void this.load();
  }

  protected async step(months: number): Promise<void> {
    this.month.set(shiftMonth(this.month(), months));
    this.view.set(null);
    this.loadError.set(null);
    await this.load();
  }

  private readonly sheetPanels = inject(FoldPanelHostService);

  /**
   * Le numéro : la fiche dans un panneau, le pointage reste derrière ; un
   * geste fait dans la fiche se relit à la fermeture
   * (`plan-rattrapages-dans-commandes.md`, lot R4).
   */
  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.sheetPanels, orderId);
    await this.load();
  }

  protected async load(): Promise<void> {
    const month = this.month();
    try {
      const view = await this.api.month(month);
      if (month === this.month()) {
        this.view.set(view);
        this.loadError.set(null);
      }
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Les commandes des restaurants n’ont pas pu être lues.'),
      );
    }
  }

  /** « Exporter le mois » : le relevé valorisé, depuis la vue déjà lue. */
  protected exportMonth(): void {
    const view = this.view();
    if (view === null) {
      return;
    }
    const csv = inHouseMonthCsv(view);
    saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), inHouseMonthFileName(view.month));
  }

  /** « Pointer » : une commande, ou toutes celles qui se pointent dans la carte. */
  protected async point(
    card: InHouseCard,
    lines: readonly InHouseLine[],
    key: string,
  ): Promise<void> {
    const orderIds = lines.map((line) => line.orderId).sort();
    if (!this.canPoint() || orderIds.length === 0 || this.busy() !== null) {
      return;
    }
    const month = this.month();
    const restaurantId = card.restaurant.companyId;
    const subject = `in-house:${restaurantId}:${month}:${orderIds.join(',')}`;
    await this.gesture(key, 'Les commandes n’ont pas pu être pointées.', async () => {
      await this.api.point(
        month,
        restaurantId,
        { orderIds, note: '' },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.notify.success(`${countOf(orderIds.length, 'commande pointée', 'commandes pointées')}.`);
    });
  }

  /** « Dépointer » une commande : elle redevient à pointer. */
  protected async retract(line: InHouseLine): Promise<void> {
    if (!this.canPoint() || this.busy() !== null) {
      return;
    }
    const subject = `retract:${line.orderId}`;
    await this.gesture(line.orderId, 'Le pointage n’a pas pu être retiré.', async () => {
      await this.adjustments.retractPointage(line.orderId, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success(`La commande ${line.orderNumber} est de nouveau à pointer.`);
    });
  }

  /** Un rattrapage est proposé : il se dit, et la commande porte désormais son écart. */
  protected async onProposed(outcome: GestureOutcome): Promise<void> {
    this.notify.success(gestureConfirmation(outcome));
    await this.load();
  }

  /** Un geste, puis le mois relu ; un refus se dit tel que le serveur le rédige. */
  private async gesture(key: string, fallback: string, run: () => Promise<void>): Promise<void> {
    this.busy.set(key);
    try {
      await run();
      await this.load();
    } catch (caught) {
      this.notify.error(caught, fallback);
    } finally {
      this.busy.set(null);
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected line(line: InHouseLine): InHouseLine {
    return line;
  }
}
