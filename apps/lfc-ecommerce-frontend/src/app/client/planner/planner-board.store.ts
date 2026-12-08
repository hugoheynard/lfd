import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { FulfillmentWindow } from '@lfd/contracts';
import type { PlannerView } from '@lfd/shop-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

import { OrderContextStore } from '../order-context.store';
import { firstQuantityOf } from '../shop/sale-unit';
import { parisDayOf } from '../shop/shelf-stock-today.store';
import { ShopClock } from '../shop/shop-clock';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { ClientPlanner } from './client-planner.service';
import {
  cardsOfDay,
  draftKey,
  latestRouting,
  mergeReceived,
  rekeyed,
  type CellTotal,
  pasted,
  type PasteOutcome,
  type PlannerChoice,
  type PlannerClipboard,
  type PlannerDrag,
} from './planner-cards';
import {
  cellKey,
  columnKey,
  daysClosedForAll,
  draftCell,
  isEditable,
  isReady,
  routingOfChoice,
  shiftDay,
  withQuantity,
  type PlannerCell,
  type PlannerRouting,
} from './planner-grid';
import { clipboardOf, pasteSet } from './planner-clipboard';
import { quoteTotal, writeColumn } from './planner-writes';

/** La période affichée : sept jours à partir de la date de départ (Hugo, 2026-12-06). */
export const PERIOD_DAYS = 7;

export type PlannerStatus = 'loading' | 'failed' | 'ready';

/** L'attente qui regroupe les gestes avant d'écrire (§ 6.1) : pas une écriture par clic. */
export const WRITE_DELAY_MS = 800;

/**
 * **L'état du planificateur** (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 6.1) — fourni par la page, une instance par visite.
 *
 * Chaque jour porte une pile de commandes, chacune avec son mode de service
 * et son heure (décidé par Hugo le 2026-12-06). Un jour sans commande en
 * montre une vide, préremplie : rien ne s'écrit tant qu'elle est vide.
 *
 * Chaque geste change la commande tout de suite, et la marque à écrire. Après
 * une courte attente, chaque commande modifiée part entière (`PUT`, avec sa
 * version), ouverte d'abord si rien n'était enregistré ; puis la vue se relit
 * et seules les commandes écrites redemandent leur devis. Un 409 (gel, ou
 * version dépassée par un autre onglet) relit tout : le serveur fait foi.
 */
@Injectable()
export class PlannerBoard {
  private readonly planner = inject(ClientPlanner);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly context = inject(OrderContextStore);
  private readonly clock = inject(ShopClock);

  readonly from = signal('');
  readonly status = signal<PlannerStatus>('loading');
  readonly view = signal<PlannerView | null>(null);
  readonly cells = signal<ReadonlyMap<string, PlannerCell>>(new Map());
  readonly totals = signal<ReadonlyMap<string, CellTotal>>(new Map());
  readonly writeError = signal<string | null>(null);
  /** Vrai après un 409 : la grille a été relue, et l'écran le dit. */
  readonly reloadedAfterConflict = signal(false);
  readonly dragging = signal<PlannerDrag | null>(null);
  /** Le presse-papier de la page : un ensemble de commandes copiées, ou rien. */
  readonly clipboard = signal<PlannerClipboard | null>(null);

  private readonly extraDays = signal<readonly string[]>([]);
  /** Le dernier mode choisi dans cette visite : il préremplit la commande suivante. */
  private readonly lastChosen = signal<PlannerRouting | null>(null);
  private readonly dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = 0;
  private rank = 0;

  /** Le préremplissage : le choix de la boutique, sinon le dernier mode choisi. */
  readonly prefillRouting = computed<PlannerRouting | null>(
    () => routingOfChoice(this.context.choice()) ?? this.lastChosen() ?? latestRouting(this.view()),
  );

  /** Les jours affichés : ceux du serveur, puis ceux ajoutés par « ＋ ». */
  readonly days = computed<readonly string[]>(() => {
    const served = this.view()?.shownDays ?? [];
    const from = this.periodStart();
    const end = this.periodEnd();
    // La première colonne est toujours le début de la période — aujourd'hui à l'ouverture.
    return [...new Set([from, ...served, ...this.extraDays()])]
      .filter((day) => day >= from && day <= end)
      .sort();
  });

  /** La période affichée : celle que le serveur a servie, sinon sept jours depuis `from`. */
  readonly periodStart = computed(() => this.view()?.from ?? this.from());

  readonly periodEnd = computed(() => {
    const start = this.periodStart();
    return this.view()?.to ?? (start === '' ? '' : shiftDay(start, PERIOD_DAYS - 1));
  });

  /**
   * Les commandes de chaque jour ; un jour à venir sans commande en montre une
   * vide. Un jour passé se consulte seulement : il montre ce qu'il porte.
   */
  readonly stacks = computed<ReadonlyMap<string, readonly PlannerCell[]>>(() => {
    const cells = [...this.cells().values()];
    const today = this.today();
    const closed = new Set(this.closedDays());
    const window = this.context.choice()?.window ?? null;
    return new Map(
      this.days().map((day) => {
        const cards = cardsOfDay(cells, day);
        return [
          day,
          cards.length > 0 || !acceptsOrders(day, today, closed)
            ? cards
            : [this.placeholder(day, window, this.prefillRouting())],
        ];
      }),
    );
  });

  /** Le jour de Paris, qui sépare ce qui se consulte de ce qui se prépare. */
  readonly today = computed(() => parisDayOf(this.clock.now()));

  /** Les jours où aucun favori ne passe (fermés), d'après les vérifications servies. */
  readonly closedDays = computed(() =>
    daysClosedForAll(this.checks(), this.favorites(), this.days()),
  );

  /** Ce jour accepte-t-il encore une commande ? Ni passé, ni fermé. */
  acceptsOrders(day: string): boolean {
    return acceptsOrders(day, this.today(), new Set(this.closedDays()));
  }

  /** Toutes les commandes affichées, à plat. */
  readonly allCards = computed<readonly PlannerCell[]>(() => [...this.stacks().values()].flat());

  readonly favorites = computed<readonly string[]>(() => this.view()?.favorites ?? []);
  readonly checks = computed(() => this.view()?.checks ?? []);
  readonly lastPlannableDay = computed(() => this.view()?.lastPlannableDay ?? null);

  cardsOf(day: string): readonly PlannerCell[] {
    return this.stacks().get(day) ?? [];
  }

  card(key: string): PlannerCell | null {
    return this.allCards().find((cell) => cell.key === key) ?? null;
  }

  async load(from: string): Promise<void> {
    if (from !== this.from()) {
      this.extraDays.set([]);
    }
    this.from.set(from);
    this.status.set(this.view() === null ? 'loading' : this.status());
    try {
      this.receive(await this.planner.read(from));
      this.status.set('ready');
      void this.quote([...this.cells().keys()]);
    } catch {
      this.status.set(this.view() === null ? 'failed' : 'ready');
    }
  }

  addDay(day: string): void {
    this.extraDays.update((days) => [...days, day]);
  }

  /** « ＋ Une commande » : une carte vide de plus ce jour-là, au mode prérempli, sans heure. */
  addCard(day: string): string {
    const shown = this.cardsOf(day);
    const next = new Map(this.cells());
    for (const cell of shown) {
      next.set(cell.key, cell);
    }
    this.rank += 1;
    const added = this.placeholder(day, null, this.prefillRouting(), this.rank);
    next.set(added.key, added);
    this.cells.set(next);
    return added.key;
  }

  /**
   * **Donne son mode et son heure à une commande.** Une commande jamais
   * écrite change sur place ; une commande enregistrée part tout de suite
   * avec son nouvel acheminement. Rend la nouvelle clé, ou `null` si la
   * commande ne s'écrit plus (commandée, gelée).
   */
  async choose(key: string, choice: PlannerChoice, now: Date): Promise<string | null> {
    await this.flushNow();
    const card = this.cells().get(key) ?? this.card(key);
    if (card === null || !isEditable(card, now)) {
      return null;
    }
    this.lastChosen.set(choice.routing);
    const moved: PlannerCell = {
      ...card,
      key: cellKey(card.day, choice.window),
      window: choice.window,
      routing: choice.routing,
    };
    this.cells.set(rekeyed(this.cells(), key, moved));
    this.dirty.delete(key);
    if (card.columnId !== null) {
      await this.writeAll([moved.key], false);
    } else if (moved.lines.length > 0) {
      this.dirty.add(moved.key);
      this.schedule();
    }
    return moved.key;
  }

  /** Copie un favori dans une commande, à sa première quantité (le minimum de l'article). */
  add(sku: string, key: string): void {
    const item = this.catalogue.itemOf(sku);
    const first = item === null ? 1 : firstQuantityOf(item);
    if (first === null) {
      return;
    }
    this.edit(key, (lines) => {
      const current = lines.find((line) => line.sku === sku)?.quantity ?? 0;
      return withQuantity(lines, sku, current + first);
    });
  }

  /** Déplace une ligne d'une commande à l'autre ; la quantité s'ajoute à celle déjà là. */
  move(sku: string, from: string, to: string): void {
    if (from === to || this.card(to) === null) {
      return;
    }
    const moved = this.card(from)?.lines.find((line) => line.sku === sku)?.quantity ?? 0;
    if (moved === 0) {
      return;
    }
    this.edit(from, (lines) => withQuantity(lines, sku, 0));
    this.edit(to, (lines) => {
      const current = lines.find((line) => line.sku === sku)?.quantity ?? 0;
      return withQuantity(lines, sku, current + moved);
    });
  }

  setQuantity(key: string, sku: string, quantity: number): void {
    this.edit(key, (lines) => withQuantity(lines, sku, quantity));
  }

  /**
   * **Supprime une commande.** Ses écritures en attente sont annulées d'abord
   * (aucun `PUT` ne la rouvrirait) ; enregistrée, elle est retirée au serveur
   * puis la grille se relit ; jamais écrite, elle quitte la pile sans appel.
   * Rend la phrase du refus, ou `null`.
   */
  async remove(key: string): Promise<string | null> {
    this.dirty.delete(key);
    const cell = this.cells().get(key) ?? this.card(key);
    const clip = this.clipboard();
    if (clip !== null && clip.items.length === 1 && clip.items[0]?.from === key) {
      this.clipboard.set(null);
    }
    if (cell === null) {
      return null;
    }
    const next = new Map(this.cells());
    next.delete(key);
    if (cell.columnId === null) {
      this.cells.set(next);
      return null;
    }
    try {
      await this.planner.withdraw(cell.columnId);
      this.cells.set(next);
      return null;
    } catch (error) {
      return httpErrorMessage(error);
    } finally {
      await this.refresh();
    }
  }

  /** Copie une commande dans le presse-papier de la page : un ensemble d'un élément. */
  copy(key: string): void {
    this.copySet([key]);
  }

  /** Copie ces commandes (les garnies seules), chacune avec son écart depuis le premier jour. */
  copySet(keys: readonly string[]): number {
    const cells = keys.flatMap((key) => {
      const cell = this.card(key);
      return cell === null ? [] : [cell];
    });
    const clip = clipboardOf(cells);
    if (clip !== null) {
      this.clipboard.set(clip);
    }
    return clip?.items.length ?? 0;
  }

  /**
   * Colle la copie sur une commande encore écrivable : ses lignes s'ajoutent,
   * et une commande sans mode ni heure prend ceux de la copie si le créneau
   * est libre ce jour-là. `null` : rien à coller (ou un ensemble de plusieurs
   * commandes, qui se colle sur un jour), ou commande figée.
   */
  paste(key: string, now: Date): PasteOutcome | null {
    const items = this.clipboard()?.items ?? [];
    const item = items.length === 1 ? items[0] : undefined;
    const target = this.card(key);
    if (item === undefined || target === null || key === item.from || !isEditable(target, now)) {
      return null;
    }
    const { cell, outcome } = pasted(target, item, this.cardsOf(target.day));
    this.cells.set(rekeyed(this.cells(), key, cell));
    this.dirty.delete(key);
    this.dirty.add(cell.key);
    this.writeError.set(null);
    this.schedule();
    return outcome;
  }

  /**
   * **« Coller ici »** : l'ensemble copié à partir de `anchor`, en NOUVELLES
   * commandes (rien n'est écrasé). Un jour visé hors de la période affichée,
   * passé ou fermé est sauté, comme une ligne fermée ce jour-là. `null` : rien
   * de copié.
   */
  pasteFrom(
    anchor: string,
  ): { readonly pasted: number; readonly skipped: number; readonly skippedLines: number } | null {
    const clip = this.clipboard();
    if (clip === null) {
      return null;
    }
    const result = pasteSet(clip, anchor, {
      cells: [...this.cells().values()],
      checks: this.checks(),
      accepts: (day) => this.acceptsPasteOn(day),
      rank: this.rank,
    });
    this.rank = result.rank;
    const next = new Map(this.cells());
    for (const card of result.cards) {
      next.set(card.key, card);
      this.dirty.add(card.key);
    }
    const shown = new Set(this.days());
    const added = [...new Set(result.cards.map((card) => card.day))].filter((d) => !shown.has(d));
    if (added.length > 0) {
      this.extraDays.update((days) => [...days, ...added]);
    }
    this.cells.set(next);
    if (result.cards.length > 0) {
      this.writeError.set(null);
      this.schedule();
    }
    return {
      pasted: result.cards.length,
      skipped: result.skippedOrders,
      skippedLines: result.skippedLines,
    };
  }

  /**
   * Un jour visé par un collage : dans la période affichée et l'horizon, et
   * accepté comme une colonne affichée (ni passé, ni fermé pour tous les
   * favoris — la même lecture que `closedDays`, sur ce seul jour).
   */
  private acceptsPasteOn(day: string): boolean {
    const limit = this.lastPlannableDay();
    if (day < this.periodStart() || day > this.periodEnd() || (limit !== null && day > limit)) {
      return false;
    }
    const closed = daysClosedForAll(this.checks(), this.favorites(), [day]);
    return acceptsOrders(day, this.today(), new Set(closed));
  }

  /**
   * Écrit tout de suite ce qui attend — à la sortie de la page, ou quand
   * l'onglet se cache ou se ferme (`keepalive` : la requête survit à la page).
   */
  flushNow(keepalive = false): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const keys = [...this.dirty];
    this.dirty.clear();
    return keys.length === 0 ? Promise.resolve() : this.writeAll(keys, keepalive);
  }

  /**
   * Un geste n'est pas encore enregistré : en attente, ou en route.
   */
  hasUnsavedWrites(): boolean {
    return this.dirty.size > 0 || this.inFlight > 0;
  }

  /** Une carte affichée mais pas encore tenue : un jour vide, ou « ＋ Une commande ». */
  private placeholder(
    day: string,
    window: FulfillmentWindow | null,
    routing: PlannerRouting | null,
    rank = 0,
  ): PlannerCell {
    const key = window !== null && routing !== null ? cellKey(day, window) : draftKey(day, rank);
    return draftCell(key, day, window, routing);
  }

  private edit(key: string, change: (lines: PlannerCell['lines']) => PlannerCell['lines']): void {
    const cell = this.card(key);
    if (cell === null) {
      return;
    }
    const next = new Map(this.cells());
    next.set(key, { ...cell, lines: change(cell.lines) });
    this.cells.set(next);
    this.dirty.add(key);
    this.writeError.set(null);
    this.schedule();
  }

  private schedule(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flushNow();
    }, WRITE_DELAY_MS);
  }

  private async writeAll(keys: readonly string[], keepalive: boolean): Promise<void> {
    let conflict = false;
    this.inFlight += 1;
    try {
      for (const key of keys) {
        try {
          await this.writeCell(key, keepalive);
        } catch (error) {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            conflict = true;
          } else {
            this.writeError.set(httpErrorMessage(error));
          }
        }
      }
    } finally {
      this.inFlight -= 1;
    }
    this.reloadedAfterConflict.set(conflict);
    await this.refresh();
    void this.quote(keys);
  }

  private async writeCell(key: string, keepalive: boolean): Promise<void> {
    const cell = this.cells().get(key);
    const written = cell === undefined ? null : await writeColumn(this.planner, cell, keepalive);
    if (cell === undefined || written === null) {
      return;
    }
    const latest = { ...(this.cells().get(key) ?? cell), ...written };
    // Sans créneau, la commande se clé par sa colonne, comme à la relecture.
    const saved = isReady(latest)
      ? latest
      : { ...latest, key: columnKey(latest.day, written.columnId) };
    this.cells.set(rekeyed(this.cells(), key, saved));
    if (saved.key !== key && this.dirty.delete(key)) {
      this.dirty.add(saved.key);
    }
  }

  /** Relit la vue sans toucher aux commandes modifiées depuis. */
  private async refresh(): Promise<void> {
    try {
      this.receive(await this.planner.read(this.from()));
    } catch {
      // La grille affichée reste : la prochaine écriture relira.
    }
  }

  private receive(view: PlannerView): void {
    this.view.set(view);
    this.cells.set(mergeReceived(view, this.cells(), this.dirty));
  }

  /** Le devis des commandes données, une requête par commande (§ 4, coût de l'écran). */
  private async quote(keys: readonly string[]): Promise<void> {
    await Promise.all(
      keys.map(async (key) => {
        const cell = this.cells().get(key);
        if (cell !== undefined) {
          this.setTotal(key, 'pending');
          this.setTotal(key, await quoteTotal(this.planner, cell));
        }
      }),
    );
  }

  private setTotal(key: string, total: CellTotal): void {
    const next = new Map(this.totals());
    next.set(key, total);
    this.totals.set(next);
  }
}

/**
 * Un jour passé se consulte seulement ; un jour fermé pour tous les favoris
 * (aujourd'hui comme à venir) n'accepte plus rien. Sans favori, rien de servi
 * ne le dit : le jour reste ouvert, et le refus du serveur parlera.
 */
function acceptsOrders(day: string, today: string, closed: ReadonlySet<string>): boolean {
  return day >= today && !closed.has(day);
}
