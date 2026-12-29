import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventDetailView, EventOrderView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { GestureIntents } from '../../shared/gesture-intents';
import { eventDayLabel } from '../event-format';
import type { EventLineDraft } from '../event-line-draft';
import { EventLineRow } from '../event-line-row/event-line-row';
import { EventLinesBulkBar } from '../event-lines-bulk-bar/event-lines-bulk-bar';
import { EventLinesEditor } from '../event-lines-editor';
import { EventLinesSummary } from '../event-lines-summary/event-lines-summary';
import { EventLinesTable } from '../event-lines-table/event-lines-table';
import { EventPurchaseOrdersCard } from '../event-purchase-orders-card/event-purchase-orders-card';
import { factsOf } from '../event-steps';
import { EventSuppliersService } from '../event-suppliers.service';
import { EventsService } from '../events.service';

type LoadState = 'loading' | 'error' | 'missing' | 'ready';

/** Un refus de l'enregistrement ; `stale` : les lignes ont changé entre-temps. */
interface Refusal {
  readonly message: string;
  readonly stale: boolean;
}

/** Le code de l'API : quelqu'un d'autre a enregistré depuis la révision lue. */
const OUTDATED_CODE = 'events.line.outdated';

/**
 * **Les produits d'une commande de l'événement**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 3.3) : quoi, combien,
 * et qui le fournit. La liste s'enregistre d'un bloc, avec la révision lue : un
 * refus garde la saisie, et seul un geste explicite la remplace.
 */
@Component({
  selector: 'app-event-lines-page',
  imports: [
    EventLineRow,
    EventLinesBulkBar,
    EventLinesSummary,
    EventLinesTable,
    EventPurchaseOrdersCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './event-lines-page.html',
  styleUrl: './event-lines-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class EventLinesPage implements HasPendingChanges {
  private readonly api = inject(EventsService);
  private readonly suppliersApi = inject(EventSuppliersService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly injector = inject(Injector);
  private readonly intents = new GestureIntents();

  /** Le segment `:id` de la route : l'événement. */
  readonly id = input.required<string>();
  readonly orderId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly event = signal<EventDetailView | null>(null);
  protected readonly order = signal<EventOrderView | null>(null);
  /** Le catalogue ne s'est pas lu : on saisit encore des libellés libres. */
  protected readonly catalogueFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<Refusal | null>(null);
  protected readonly editor = new EventLinesEditor();
  private readonly rows = viewChildren(EventLineRow);

  protected readonly archived = computed(() => this.event()?.archivedAt != null);
  protected readonly canWrite = computed(
    () => this.permissions.can('events:write') && !this.archived(),
  );
  protected readonly title = computed(() => {
    const name = this.order()?.name;
    return name === undefined ? 'Produits' : `Produits : ${name}`;
  });
  protected readonly subtitle = computed(() => {
    const order = this.order();
    return order === null ? '' : `${this.event()?.name ?? ''} · ${eventDayLabel(order.day)}`;
  });
  protected readonly noSupplier = computed(() =>
    this.editor.suppliers().every(({ archivedAt }) => archivedAt !== null),
  );
  protected readonly organized = computed(() => {
    const event = this.event();
    return event !== null && factsOf(event).organizer !== null;
  });
  /** Le bon d'une autre entité ne se commande pas dans l'application. */
  protected readonly workshops = computed(
    () =>
      new Set(this.editor.suppliers().flatMap(({ id, kind }) => (kind === 'workshop' ? [id] : []))),
  );
  protected readonly customerHasAccount = computed(() => {
    const event = this.event();
    return event !== null && factsOf(event).orderTerms !== null;
  });
  protected readonly recorded = computed(() => this.order()?.lines ?? []);
  protected readonly supplierNames = computed(
    () =>
      new Map([
        ...this.recorded().flatMap(({ supplierId, supplierName }) =>
          supplierId === null || supplierName === null ? [] : [[supplierId, supplierName] as const],
        ),
        ...this.editor.suppliers().map(({ id, name }) => [id, name] as const),
      ]),
  );
  protected readonly blocked = computed(() => {
    const ranks = this.editor.blocked();
    return ranks.length === 0
      ? ''
      : `${ranks.length === 1 ? 'Ligne' : 'Lignes'} ${ranks.join(', ')}`;
  });
  /** La sortie a été retenue une fois ; reprendre la saisie la retient de nouveau. */
  protected readonly warned = linkedSignal({
    source: this.editor.lines,
    computation: () => false,
  });

  constructor() {
    effect(() => {
      this.id();
      this.orderId();
      untracked(() => void this.load());
    });
  }

  /** La première sortie est retenue et dite ; la seconde passe. */
  canLeave(): boolean {
    if (!this.canWrite() || !this.editor.dirty() || this.warned()) {
      return true;
    }
    this.warned.set(true);
    return false;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.canWrite() && this.editor.dirty()) {
      event.preventDefault();
    }
  }

  protected add(after: string | null = null): void {
    this.focusProduct(this.editor.add(after));
  }

  protected duplicate(line: EventLineDraft): void {
    this.focusProduct(this.editor.duplicate(line));
  }

  protected remove(key: string): void {
    this.focusProduct(this.editor.remove(key));
  }

  protected move(key: string, offset: -1 | 1): void {
    this.editor.move(key, offset);
    this.afterRender(() => this.rowOf(key)?.focusMove(offset));
  }

  async load(): Promise<void> {
    this.state.set('loading');
    this.refusal.set(null);
    try {
      const event = await this.api.detail(this.id());
      const order = factsOf(event).orders.find(({ id }) => id === this.orderId());
      if (order === undefined) {
        this.state.set('missing');
        return;
      }
      this.event.set(event);
      this.order.set(order);
      if (this.canWrite()) {
        await this.loadChoices();
      }
      this.editor.reset(order.lines);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /**
   * Relit la commande après un geste sur ses bons, sans repasser par le
   * chargement. Une saisie en cours reste, avec la révision qu'elle a lue :
   * l'enregistrer par-dessus celle d'un autre doit encore être refusé.
   */
  protected readonly refresh = async (): Promise<void> => {
    try {
      const event = await this.api.detail(this.id());
      const order = factsOf(event).orders.find(({ id }) => id === this.orderId());
      const known = this.order();
      if (order === undefined || known === null) {
        this.state.set('missing');
        return;
      }
      this.event.set(event);
      if (this.editor.dirty()) {
        const { lines, linesRevision } = known;
        this.order.set({ ...order, lines, linesRevision });
        return;
      }
      this.order.set(order);
      if (order.linesRevision !== known.linesRevision) {
        this.editor.reset(order.lines);
      }
    } catch (error) {
      this.notify.error(error, 'La commande n’a pas pu être relue. Rechargez la page.');
    }
  };

  protected async save(): Promise<void> {
    const order = this.order();
    const lines = this.editor.payload();
    if (order === null || lines === null || !this.editor.dirty() || this.saving()) {
      return;
    }
    const payload = { expectedRevision: order.linesRevision, lines };
    // La saisie dans le sujet : corrigée après un envoi perdu, elle est un autre geste.
    const subject = `event-lines:${order.id}:${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.setOrderLines(this.id(), order.id, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
    } catch (error) {
      this.refusal.set({
        message: httpErrorMessage(error, 'Les lignes n’ont pas pu être enregistrées.'),
        stale: isOutdated(error),
      });
      return;
    } finally {
      this.saving.set(false);
    }
    this.editor.settle();
    this.notify.success('Produits enregistrés.');
    await this.load();
  }

  private async loadChoices(): Promise<void> {
    const articles = this.suppliersApi.articles().then(
      (list) => ({ list, failed: false }),
      () => ({ list: [], failed: true }),
    );
    const suppliers = await this.suppliersApi.list();
    const { list, failed } = await articles;
    this.editor.suppliers.set(suppliers);
    this.editor.articles.set(list);
    this.catalogueFailed.set(failed);
  }

  /** `null` : plus aucune ligne, ou la liste est pleine. */
  private focusProduct(key: string | null): void {
    if (key !== null) {
      this.afterRender(() => this.rowOf(key)?.focusProduct());
    }
  }

  private rowOf(key: string): EventLineRow | undefined {
    return this.rows().find((row) => row.line().key === key);
  }

  private afterRender(then: () => void): void {
    afterNextRender(then, { injector: this.injector });
  }
}

function isOutdated(error: unknown): boolean {
  const body: unknown = error instanceof HttpErrorResponse ? error.error : null;
  return typeof body === 'object' && body !== null && 'code' in body && body.code === OUTDATED_CODE;
}
