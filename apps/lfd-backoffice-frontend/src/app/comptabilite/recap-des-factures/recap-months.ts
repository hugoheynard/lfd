import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  InvoiceRecapEntityView,
  InvoiceRecapRowView,
  InvoiceRecapSummaryView,
  InvoiceRecapView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

import { day } from '../invoice-dossier-format';
import { periodLabel } from '../issued-invoice-format';
import { IssuedInvoicesService } from '../issued-invoices.service';
import { ALL_MONTHS, currentMonth, type RecapScope } from './recap-scope';
import { shiftMonth } from './recap-wording';

/** Au-delà de tant de mois d'affilée sans pièce, la liste s'arrête : rien n'a été émis avant. */
export const RECAP_EMPTY_MONTHS_LIMIT = 24;

/**
 * **Les mois lus par le récap.** Le mois est l'unité de lecture du serveur :
 * un mois choisi en lit un, « Tous les mois » part du mois en cours et remonte
 * d'un mois à chaque {@link loadMore}.
 *
 * Une lecture partie avant un changement de mois ou d'entité est ignorée à son
 * retour : sans cela, deux clics rapides afficheraient un mois sous le nom
 * d'un autre.
 */
@Injectable()
export class RecapMonths {
  private readonly api = inject(IssuedInvoicesService);

  private readonly _scope = signal<RecapScope>(currentMonth());
  private readonly _entity = signal<string | null>(null);
  /** Du plus récent au plus ancien. */
  private readonly loaded = signal<readonly InvoiceRecapView[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly nextMonth = signal(currentMonth());
  private readonly emptyStreak = signal(0);
  /** Le jour du filtre « Du » : la liste continue ne remonte pas plus loin. */
  private readonly floor = signal('');
  /** Une par ouverture : ce qui revient d'une ouverture passée est ignoré. */
  private opening = 0;

  readonly scope = this._scope.asReadonly();
  readonly entity = this._entity.asReadonly();
  readonly loading = this._loading.asReadonly();
  /** L'échec de la dernière lecture ; les mois déjà là restent. */
  readonly error = this._error.asReadonly();
  readonly allMonths = computed(() => this._scope() === ALL_MONTHS);
  readonly rows = computed((): readonly InvoiceRecapRowView[] =>
    this.loaded().flatMap(({ rows }) => rows),
  );
  readonly started = computed(() => this.loaded().length > 0);
  /** Les chiffres du mois affiché ; `null` sur la liste continue, qui n'en a pas. */
  readonly summary = computed((): InvoiceRecapSummaryView | null =>
    this.allMonths() ? null : (this.loaded()[0]?.summary ?? null),
  );
  /** Les entités des mois lus, sans doublon. */
  readonly entities = computed((): readonly InvoiceRecapEntityView[] => [
    ...new Map(
      this.loaded()
        .flatMap(({ entities }) => entities ?? [])
        .map((entity) => [entity.legalEntityId, entity]),
    ).values(),
  ]);
  readonly oldest = computed(() => this.loaded().at(-1)?.month ?? null);
  /** Le mois d'où vient chaque pièce : l'archive se demande par mois. */
  readonly monthOf = computed(
    () =>
      new Map(
        this.loaded().flatMap(({ month, rows }) =>
          rows.map((row) => [row.invoiceId, month] as const),
        ),
      ),
  );
  /** Pourquoi la liste continue ne remonte plus ; `null` tant qu'elle peut. */
  readonly endReason = computed((): string | null => {
    const floor = this.floor();
    if (floor !== '' && this.nextMonth() < floor.slice(0, 7)) {
      return `Toutes les pièces depuis le ${day(floor)} sont chargées.`;
    }
    if (this.emptyStreak() < RECAP_EMPTY_MONTHS_LIMIT) return null;
    const oldest = [...this.loaded()].reverse().find(({ rows }) => rows.length > 0);
    return oldest === undefined
      ? `Aucune pièce sur les ${String(RECAP_EMPTY_MONTHS_LIMIT)} derniers mois.`
      : `Plus de pièce avant ${periodLabel(oldest.month)}.`;
  });
  readonly canLoadMore = computed(() =>
    this.allMonths() ? this.endReason() === null : !this.started(),
  );
  /** « Du » remonte plus loin que les mois lus : il en manque. */
  readonly behindFloor = computed(() => {
    const floor = this.floor().slice(0, 7);
    return this.allMonths() && floor !== '' && this.nextMonth() >= floor;
  });

  /** Une pièce, telle que la dernière lecture la dit. */
  rowOf(invoiceId: string): InvoiceRecapRowView | undefined {
    return this.rows().find((row) => row.invoiceId === invoiceId);
  }

  setFloor(from: string): void {
    this.floor.set(from);
  }

  /** Repart de zéro sur un mois ou sur la liste continue, pour une entité ou toutes. */
  async open(scope: RecapScope, entity: string | null): Promise<void> {
    this.opening += 1;
    this._scope.set(scope);
    this._entity.set(entity);
    this.loaded.set([]);
    this.emptyStreak.set(0);
    this.nextMonth.set(scope === ALL_MONTHS ? currentMonth() : scope);
    this._loading.set(false);
    await this.loadMore();
  }

  /** Lit le prochain mois et le met au bout de la liste. */
  async loadMore(): Promise<void> {
    if (this._loading() || !this.canLoadMore()) return;
    const opening = this.opening;
    const month = this.nextMonth();
    this._loading.set(true);
    this._error.set(null);
    try {
      const view = await this.api.recap(month, this._entity());
      if (opening !== this.opening) return;
      this.loaded.update((views) => [...views, view]);
      this.emptyStreak.update((streak) => (view.rows.length === 0 ? streak + 1 : 0));
      this.nextMonth.set(shiftMonth(month, -1));
    } catch (caught) {
      if (opening !== this.opening) return;
      this._error.set(
        httpErrorMessage(caught, `Les pièces de ${periodLabel(month)} sont illisibles.`),
      );
    } finally {
      if (opening === this.opening) this._loading.set(false);
    }
  }

  /** Relit les seuls mois qui portent ces pièces ; les autres restent tels quels. */
  async reloadMonthsOf(ids: readonly string[]): Promise<void> {
    const opening = this.opening;
    const months = new Set(ids.map((id) => this.monthOf().get(id)).filter((m) => m !== undefined));
    for (const month of months) {
      const view = await this.api.recap(month, this._entity());
      if (opening !== this.opening) return;
      this.loaded.update((views) => views.map((entry) => (entry.month === month ? view : entry)));
    }
  }
}
