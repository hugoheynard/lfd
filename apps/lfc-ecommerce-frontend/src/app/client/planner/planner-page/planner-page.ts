import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FulfillmentWindow } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldComboboxComponent,
  FoldDateComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  FoldPopoverTriggerDirective,
  FoldViewNavComponent,
  type FoldViewNavItem,
} from 'fold-ng';

import { ClientContent } from '../../client-content.service';
import { ClientLocale } from '../../client-locale.service';
import { plannerCopy } from '../../copy/screens/planner.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { formatWindow } from '../../format-hour';
import { ClientBannerOutlet } from '../../nav/client-banner';
import { ClientBannerBlock } from '../../nav/client-banner-block/client-banner-block';
import { parisDayOf } from '../../shop/shelf-stock-today.store';
import { FAVORITES_SHELF, SHELF_PARAM } from '../../shop/shelves';
import { ServicePoints } from '../../shop/pickup-points.store';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import { ShopClock } from '../../shop/shop-clock';
import { PERIOD_DAYS, PlannerBoard } from '../planner-board.store';
import { PlannerCellComponent, type PlannerTarget } from '../planner-cell/planner-cell';
import { PlannerHelpMark } from '../planner-help-mark/planner-help-mark';
import { helpStepsByCard, readHelpOn, writeHelpOn } from '../planner-help';
import {
  canAddDay,
  dayRefusalOf,
  firstFreeDay,
  isEditable,
  isReady,
  nextDay,
  shiftDay,
  type PlannerCell,
  type PlannerRouting,
} from '../planner-grid';
import { recheckAtNearestClose } from '../planner-recheck';
import { dayList } from '../planner-day-list';
import { searchProducts } from '../planner-search';
import { PlannerOrderDialog } from '../planner-order-dialog/planner-order-dialog';

/** Un favori de la colonne de gauche, prêt à dessiner. */
interface FavoriteRow {
  readonly sku: string;
  readonly name: string;
  /** « Pas commandable lun. 1 » au repos, ou `null` s'il passe partout. */
  readonly notOrderable: string | null;
}

/**
 * `/planificateur` — **le planificateur de commandes** d'un pro (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 6.1 et § 6.2).
 *
 * Ligne 1 : la date de départ. Puis la grille :
 * les favoris à gauche sur toute la hauteur, puis un jour par colonne, chacun
 * avec sa pile de commandes ; chaque carte devient une commande quand son jour
 * ferme. On glisse un favori dans une carte (copie), une ligne d'une carte à
 * l'autre (déplacement), ou on passe par les menus « Ajouter à… » et
 * « Déplacer vers… », qui sont aussi le geste au téléphone, où les jours
 * passent en onglets.
 *
 * Chaque jour porte une pile de commandes ; chacune a son mode de service et
 * son heure, choisis dans la page par le dialogue {@link PlannerOrderDialog}
 * (décidé par Hugo le 2026-12-06).
 *
 * Page du shell client : bandeau `clientBanner`, pas de `fold-page-layout`.
 */
@Component({
  selector: 'app-planner-page',
  host: { '(document:keydown.escape)': 'cancelCopyOnEscape()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PlannerBoard],
  imports: [
    ClientBannerBlock,
    ClientBannerOutlet,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldComboboxComponent,
    FoldDateComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPopoverTriggerDirective,
    FoldViewNavComponent,
    PlannerCellComponent,
    PlannerHelpMark,
    RouterLink,
  ],
  templateUrl: './planner-page.html',
  styleUrl: './planner-page.scss',
})
export class PlannerPage {
  protected readonly copy = screenCopy('planner', plannerCopy);
  protected readonly board = inject(PlannerBoard);
  private readonly points = inject(ServicePoints);
  private readonly content = inject(ClientContent);
  private readonly panels = inject(FoldPanelHostService);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly clock = inject(ShopClock);
  private readonly locale = inject(ClientLocale);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly favoritesShelf = { [SHELF_PARAM]: FAVORITES_SHELF };
  protected readonly today = computed(() => parisDayOf(this.clock.now()));
  protected readonly activeDay = signal<string>('');

  protected readonly days = this.board.days;

  /** Ce que la dernière copie ou le dernier collage a fait, annoncé une fois. */
  protected readonly clipboardNotice = signal<string | null>(null);

  /** L'adresse du service commercial, celle que le pied de page affiche ; `null` sans elle. */
  protected readonly salesEmail = computed(() => {
    const email = this.content.identity().email;
    return email === '' ? null : email;
  });

  /** La recherche de produits : dans le catalogue déjà en mémoire, aucune requête de plus. */
  protected readonly searchQuery = signal('');
  protected readonly searchOptions = computed(() =>
    searchProducts(this.catalogue.items(), this.searchQuery()).map((item) => ({
      value: item.sku,
      label: item.name,
    })),
  );

  /** Le produit choisi dans la recherche : il se comporte comme un favori. */
  protected readonly found = signal<{ readonly sku: string; readonly name: string } | null>(null);
  protected readonly foundMenuOpen = signal(false);

  /** Choisir un résultat (clic ou Entrée) le pose en tête et ouvre « Ajouter à… ». */
  protected pickFound(sku: string): void {
    this.found.set({ sku, name: this.catalogue.itemOf(sku)?.name ?? sku });
    this.foundMenuOpen.set(true);
  }

  /** Le mode d'aide : désactivé par défaut, retenu par navigateur. */
  protected readonly helpOn = signal(this.browser && readHelpOn());

  /** Les étapes d'aide portées par chaque commande : la première où leur zone existe. */
  private readonly helpCards = computed(() =>
    helpStepsByCard(this.board.allCards(), (cell) => this.editable(cell)),
  );

  protected helpStepsOf(key: string): readonly number[] {
    return this.helpCards().get(key) ?? [];
  }

  protected helpName(step: number): string {
    return this.copy()
      .helpMarkName.replace('{n}', String(step))
      .replace('{title}', this.copy().helpSteps[step - 1]?.title ?? '');
  }

  protected toggleHelp(): void {
    this.helpOn.update((on) => !on);
    writeHelpOn(this.helpOn());
  }

  /** Ouvre la messagerie vers le service commercial (aucun formulaire). */
  protected writeSales(email: string): void {
    window.location.assign(`mailto:${email}`);
  }

  /** La date choisie dans « Ajouter un jour », remise à vide une fois ajoutée. */
  protected readonly pickedDay = signal('');

  /** « Ajouter un jour » part de la date de départ, jamais d'avant aujourd'hui. */
  protected readonly addDayFloor = computed(() => {
    const from = this.board.periodStart();
    const today = this.today();
    return from > today ? from : today;
  });

  /** « Ajouter un jour » s'arrête à la fin de la période, et au dernier jour planifiable. */
  protected readonly addDayCeiling = computed<string | null>(() => {
    const limit = this.board.lastPlannableDay();
    const end = this.board.periodEnd();
    return limit === null || end === '' ? null : end < limit ? end : limit;
  });

  /** Il reste un jour à ajouter entre ce plancher et ce plafond. */
  protected readonly canPickDay = computed(
    () => firstFreeDay(this.addDayFloor(), this.addDayCeiling(), this.days()) !== null,
  );

  /** « 7 jours suivants » s'éteint au-delà du dernier jour planifiable. */
  protected readonly canGoNext = computed(() => {
    const limit = this.board.lastPlannableDay();
    return limit !== null && shiftDay(this.board.periodStart(), PERIOD_DAYS) <= limit;
  });

  /** Pourquoi « Ajouter un jour » est éteint, ou ce qu'il fait. */
  protected readonly addDayHint = computed(() => {
    const copy = this.copy();
    const limit = this.addDayCeiling();
    if (limit === null) {
      return copy.noMoreDays;
    }
    return this.canPickDay()
      ? copy.addDayHint
      : copy.allDaysShown.replace('{day}', this.dayLabel(limit));
  });

  protected readonly dayTabs = computed<readonly FoldViewNavItem[]>(() =>
    this.days().map((day) => ({ key: day, label: this.dayLabel(day) })),
  );

  /**
   * Les jours où AUCUN favori ne passe (un jour fermé) : la raison est la même
   * pour tous, elle se dit une seule fois en tête de la colonne.
   */
  private readonly closedForAll = this.board.closedDays;

  /** L'avis commun, ou `null`. */
  protected readonly favoritesNotice = computed<string | null>(() => {
    const days = this.closedForAll();
    return days.length === 0
      ? null
      : this.copy().tooLateFor.replace('{days}', dayList(days, this.locale.current()));
  });

  protected readonly favoriteRows = computed<readonly FavoriteRow[]>(() => {
    const checks = this.board.checks();
    const copy = this.copy();
    const common = new Set(this.closedForAll());
    return this.board.favorites().map((sku) => {
      // Sous l'article, seules les raisons qui lui sont propres.
      const refused = this.days().filter(
        (day) => !common.has(day) && dayRefusalOf(checks, sku, day) !== null,
      );
      return {
        sku,
        name: this.catalogue.itemOf(sku)?.name ?? sku,
        notOrderable:
          refused.length === 0
            ? null
            : copy.notOrderableOn.replace(
                '{days}',
                refused.map((d) => this.dayLabel(d)).join(', '),
              ),
      };
    });
  });

  /** Toutes les commandes encore écrivables, pour les menus. */
  private readonly editableCells = computed<readonly PlannerCell[]>(() => {
    const now = this.clock.now();
    return this.board.allCards().filter((cell) => isEditable(cell, now));
  });

  constructor() {
    void this.catalogue.hydrate();
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      void this.board.flushNow();
    });
    if (!this.browser) {
      return;
    }
    // La période s'ouvre sur aujourd'hui (jour de Paris).
    void this.board.load(this.today());
    void this.points.hydrate();
    effect(() => {
      const days = this.days();
      if (!days.includes(this.activeDay()) && days[0] !== undefined) {
        this.activeDay.set(days[0]);
      }
    });
    recheckAtNearestClose(this.board, destroyRef);
    flushWhenLeaving(this.board, destroyRef);
  }

  /** Déplace la période de sept jours, en arrière (le passé se consulte) ou en avant. */
  protected shiftPeriod(direction: -1 | 1): void {
    if (direction === 1 && !this.canGoNext()) {
      return;
    }
    void this.board.load(shiftDay(this.board.periodStart(), direction * PERIOD_DAYS));
  }

  protected retry(): void {
    void this.board.load(this.board.from());
  }

  protected changeFrom(day: string): void {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(day)) {
      void this.board.load(day);
    }
  }

  /** Ajoute CE jour seul ; un jour hors bornes ou déjà affiché est ignoré. */
  protected addDay(day: string): void {
    this.pickedDay.set(day);
    if (canAddDay(day, this.addDayFloor(), this.addDayCeiling(), this.days())) {
      this.board.addDay(day);
      this.activeDay.set(day);
    }
    // La date se remet à vide : le contrôle sert à ajouter, pas à montrer un jour.
    queueMicrotask(() => this.pickedDay.set(''));
  }

  protected dayLabel(day: string): string {
    return new Intl.DateTimeFormat(this.locale.current(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00.000Z`));
  }

  protected windowLabel(window: FulfillmentWindow): string {
    return formatWindow(window.start, window.end, this.copy().before);
  }

  /** L'en-tête d'une commande : « Retrait · Le Labo · 7 h – 9 h », ou l'invite à choisir. */
  protected heading(cell: PlannerCell): string {
    if (isReady(cell)) {
      return `${this.routingLabel(cell.routing)} · ${this.windowLabel(cell.window)}`;
    }
    // Une commande directe sans créneau convenu : son mode seul.
    return cell.origin === 'direct' && cell.routing !== null
      ? this.routingLabel(cell.routing)
      : this.copy().chooseRouting;
  }

  protected cellLabel(cell: PlannerCell): string {
    return this.copy()
      .cellName.replace('{day}', this.dayLabel(cell.day))
      .replace('{slot}', this.heading(cell));
  }

  /** Le mode et le lieu : « Retrait · Le Labo », « Livraison à Annecy ». */
  private routingLabel(routing: PlannerRouting): string {
    const copy = this.copy();
    if (routing.method === 'delivery' && routing.deliveryAddress !== null) {
      return copy.deliveryTo.replace('{city}', routing.deliveryAddress.ville);
    }
    const point = this.points.pickups().find((entry) => entry.id === routing.pickupAddressId);
    return point === undefined ? copy.pickup : copy.pickupAt.replace('{place}', point.label);
  }

  /** Un jour passé, ou fermé, se consulte : ni carte vide d'office, ni ajout. */
  protected acceptsOrders(day: string): boolean {
    return this.board.acceptsOrders(day);
  }

  /** La tuile « + » : le lendemain du dernier jour, s'il reste dans la période et l'horizon. */
  protected readonly nextDayTile = computed<string | null>(() => {
    const last = this.days().at(-1);
    const ceiling = this.addDayCeiling();
    if (last === undefined || ceiling === null) {
      return null;
    }
    const next = nextDay(last);
    return next <= ceiling ? next : null;
  });

  protected addNextDay(): void {
    const day = this.nextDayTile();
    if (day !== null) {
      this.addDay(day);
    }
  }

  protected addCard(day: string): void {
    this.board.addCard(day);
  }

  /**
   * « Changer » / « Choisir » : le dialogue de CETTE commande, prérempli de son
   * mode (ou du préremplissage) et de son heure.
   */
  protected async change(cell: PlannerCell): Promise<void> {
    const taken = this.board
      .cardsOf(cell.day)
      .filter((other) => other.key !== cell.key)
      .flatMap((other) => (other.window === null ? [] : [other.window]));
    const choice = await PlannerOrderDialog.open(this.panels, {
      day: cell.day,
      routing: cell.routing ?? this.board.prefillRouting(),
      window: cell.window,
      taken,
      remove: this.removable(cell) ? () => this.removeCard(cell.key) : null,
    }).closed;
    if (choice !== undefined) {
      await this.board.choose(cell.key, choice, this.clock.now());
    }
  }

  protected editable(cell: PlannerCell): boolean {
    return isEditable(cell, this.clock.now());
  }

  /** Les cases où une ligne peut aller, sauf `from`, avec le refus de chacune. */
  protected targetsFrom(from: string | null): (sku: string) => readonly PlannerTarget[] {
    return (sku) => {
      const checks = this.board.checks();
      return this.editableCells()
        .filter((cell) => cell.key !== from)
        .map((cell) => ({
          key: cell.key,
          label: this.cellLabel(cell),
          refusal: dayRefusalOf(checks, sku, cell.day),
        }));
    };
  }

  /** Pendant un glisser : `''` si la case accepte, la phrase du refus sinon ; `null` au repos. */
  protected dropState(cell: PlannerCell): string | null {
    const drag = this.board.dragging();
    if (drag === null || drag.from === cell.key) {
      return null;
    }
    return dayRefusalOf(this.board.checks(), drag.sku, cell.day) ?? '';
  }

  protected startFavoriteDrag(event: DragEvent, sku: string): void {
    event.dataTransfer?.setData('text/plain', sku);
    if (event.dataTransfer !== null) {
      event.dataTransfer.effectAllowed = 'copy';
    }
    this.board.dragging.set({ sku, from: null });
  }

  protected endDrag(): void {
    this.board.dragging.set(null);
  }

  protected dropOn(cell: PlannerCell): void {
    const drag = this.board.dragging();
    this.board.dragging.set(null);
    if (drag === null) {
      return;
    }
    if (drag.from === null) {
      this.board.add(drag.sku, cell.key);
    } else {
      this.board.move(drag.sku, drag.from, cell.key);
    }
  }

  /** Une commande encore écrivable, et réelle : pas la carte vide qu'un jour montre d'office. */
  private removable(cell: PlannerCell): boolean {
    return this.editable(cell) && this.board.cells().has(cell.key);
  }

  private async removeCard(key: string): Promise<string | null> {
    const refusal = await this.board.remove(key);
    if (refusal === null) {
      this.clipboardNotice.set(this.copy().removed);
    }
    return refusal;
  }

  protected copyOrder(cell: PlannerCell): void {
    this.board.copy(cell.key);
    this.clipboardNotice.set(this.copy().copied);
  }

  protected pasteOrder(cell: PlannerCell): void {
    const outcome = this.board.paste(cell.key, this.clock.now());
    if (outcome !== null) {
      const copy = this.copy();
      this.clipboardNotice.set(outcome === 'pasted' ? copy.pasted : copy.pastedLinesOnly);
    }
  }

  /** Une copie d'UNE commande se colle sur toute AUTRE commande encore écrivable. */
  protected canPaste(cell: PlannerCell): boolean {
    const items = this.board.clipboard()?.items ?? [];
    return items.length === 1 && items[0]?.from !== cell.key && this.editable(cell);
  }

  /** Les commandes cochées, par clé. */
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  /** Les commandes cochées encore affichées (une clé change quand la commande s'écrit). */
  protected readonly selectedCount = computed(
    () => this.board.allCards().filter((cell) => this.selected().has(cell.key)).length,
  );

  protected readonly selectionText = computed(() => {
    const n = this.selectedCount();
    const copy = this.copy();
    return n === 1 ? copy.selectedOne : copy.selectedMany.replace('{n}', String(n));
  });

  /** Une commande se coche quand elle est garnie. */
  protected selectable(cell: PlannerCell): boolean {
    return cell.lines.length > 0;
  }

  protected toggleSelected(key: string, on: boolean): void {
    const next = new Set(this.selected());
    if (on) {
      next.add(key);
    } else {
      next.delete(key);
    }
    this.selected.set(next);
  }

  /** La case d'un jour : `all`, `some` ou `none` de ses commandes garnies cochées. */
  protected dayState(day: string): 'all' | 'some' | 'none' {
    const keys = this.filledKeys(day);
    const on = keys.filter((key) => this.selected().has(key)).length;
    return on === 0 ? 'none' : on === keys.length ? 'all' : 'some';
  }

  protected hasFilled(day: string): boolean {
    return this.filledKeys(day).length > 0;
  }

  /** Cocher un jour coche toutes ses commandes garnies ; le décocher les décoche. */
  protected toggleDay(day: string, on: boolean): void {
    const next = new Set(this.selected());
    for (const key of this.filledKeys(day)) {
      if (on) {
        next.add(key);
      } else {
        next.delete(key);
      }
    }
    this.selected.set(next);
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  protected copySelection(): void {
    const count = this.board.copySet([...this.selected()]);
    if (count > 0) {
      this.clipboardNotice.set(
        count === 1 ? this.copy().copied : this.copy().copiedSet.replace('{n}', String(count)),
      );
    }
    this.clearSelection();
  }

  /** « Coller ici » : sur un jour qui accepte des commandes, tant qu'un ensemble est copié. */
  protected canPasteHere(day: string): boolean {
    return this.board.clipboard() !== null && this.acceptsOrders(day);
  }

  protected pasteHere(day: string): void {
    const result = this.board.pasteFrom(day);
    if (result === null) {
      return;
    }
    const copy = this.copy();
    const said = copy.pastedSet
      .replace('{pasted}', String(result.pasted))
      .replace('{skipped}', String(result.skipped));
    this.clipboardNotice.set(
      result.skippedLines === 0
        ? said
        : `${said} ${copy.skippedLines.replace('{n}', String(result.skippedLines))}`,
    );
  }

  private filledKeys(day: string): readonly string[] {
    return this.board
      .cardsOf(day)
      .filter((cell) => this.selectable(cell))
      .map((cell) => cell.key);
  }

  protected cancelCopy(): void {
    this.board.clipboard.set(null);
    this.clipboardNotice.set(null);
  }

  /** Échap vide le presse-papier — sauf quand un dialogue l'attend pour se fermer. */
  protected cancelCopyOnEscape(): void {
    if (this.board.clipboard() !== null && this.panels.panels().length === 0) {
      this.cancelCopy();
    }
  }

  protected addTo(sku: string, key: string): void {
    this.board.add(sku, key);
  }
}

/**
 * Quitter l'onglet ne perd pas le dernier geste : un onglet qui se cache
 * (changement d'onglet, mise en veille du téléphone) ou se ferme écrit tout
 * de suite ce qui attend, en `keepalive`. Si un geste n'est pas encore
 * enregistré, le navigateur demande confirmation avant de fermer.
 */
function flushWhenLeaving(board: PlannerBoard, destroyRef: DestroyRef): void {
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') {
      void board.flushNow(true);
    }
  };
  const onPageHide = (): void => {
    void board.flushNow(true);
  };
  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (board.hasUnsavedWrites()) {
      void board.flushNow(true);
      event.preventDefault();
    }
  };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onBeforeUnload);
  destroyRef.onDestroy(() => {
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onBeforeUnload);
  });
}
