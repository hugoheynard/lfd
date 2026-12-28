import { computed, signal } from '@angular/core';
import {
  EVENT_LINES_MAX,
  type EventArticleView,
  type EventLineView,
  type EventSupplierView,
} from '@lfd/backoffice-contracts';

import {
  assignSupplier,
  changeLine,
  copyOfLine,
  draftsOf,
  emptyLine,
  insertAfter,
  lineIssues,
  linesPayloadOf,
  moveLine,
  sameLines,
  withArticle,
  withFreeLabel,
  workshopOf,
  type EventLineChange,
  type EventLineDraft,
} from './event-line-draft';

/**
 * **Les lignes d'une commande en cours de saisie** : la liste, la sélection, et
 * ce qui a changé depuis la dernière lecture. Rien n'y parle au serveur.
 */
export class EventLinesEditor {
  private readonly drafts = signal<readonly EventLineDraft[]>([]);
  private readonly recorded = signal<readonly EventLineDraft[]>([]);
  private readonly picked = signal<ReadonlySet<string>>(new Set());
  private readonly spoken = signal('');
  private added = 0;

  readonly suppliers = signal<readonly EventSupplierView[]>([]);
  readonly articles = signal<readonly EventArticleView[]>([]);
  readonly lines = this.drafts.asReadonly();
  readonly selection = this.picked.asReadonly();
  /** Le dernier geste, dit à qui ne voit pas la liste bouger. */
  readonly announcement = this.spoken.asReadonly();

  readonly workshopId = computed(() => workshopOf(this.suppliers()));
  readonly dirty = computed(() => !sameLines(this.drafts(), this.recorded()));
  readonly full = computed(() => this.drafts().length >= EVENT_LINES_MAX);
  readonly payload = computed(() => linesPayloadOf(this.drafts(), this.suppliers()));
  /** Les numéros des lignes qui ne peuvent pas s'enregistrer. */
  readonly blocked = computed(() =>
    this.drafts().flatMap((line, index) =>
      lineIssues(line, this.suppliers()).length > 0 ? [index + 1] : [],
    ),
  );

  /** Repart de ce qui est enregistré ; la saisie en cours s'efface. */
  reset(lines: readonly EventLineView[]): void {
    const drafts = draftsOf(lines);
    this.drafts.set(drafts);
    this.recorded.set(drafts);
    this.picked.set(new Set());
    this.spoken.set('');
  }

  /** Ce qui est à l'écran vient d'être enregistré. */
  settle(): void {
    this.recorded.set(this.drafts());
  }

  select(keys: ReadonlySet<string>): void {
    this.picked.set(keys);
  }

  toggle(key: string, chosen: boolean): void {
    this.picked.update((keys) => {
      const next = new Set(keys);
      if (chosen) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  /** Ajoute une ligne sous `after`, ou à la fin ; rend sa clé, `null` si la liste est pleine. */
  add(after: string | null = null): string | null {
    const lines = this.drafts();
    const previous = after === null ? lines.at(-1) : lines.find(({ key }) => key === after);
    return this.insert(after, (key) => emptyLine(key, previous?.section ?? ''), 'ajoutée');
  }

  duplicate(line: EventLineDraft): string | null {
    return this.insert(line.key, (key) => copyOfLine(line, key), 'dupliquée');
  }

  /** Retire la ligne ; rend la clé de celle qui prend sa place, `null` s'il n'en reste pas. */
  remove(key: string): string | null {
    const lines = this.drafts();
    const index = lines.findIndex((line) => line.key === key);
    const rest = lines.filter((line) => line.key !== key);
    this.drafts.set(rest);
    this.toggle(key, false);
    this.spoken.set(`Ligne ${String(index + 1)} retirée.`);
    return (rest[index] ?? rest.at(-1))?.key ?? null;
  }

  move(key: string, offset: -1 | 1): void {
    this.drafts.update((lines) => moveLine(lines, key, offset));
    this.spoken.set(`Ligne placée au rang ${String(this.rankOf(key))}.`);
  }

  change(key: string, change: EventLineChange): void {
    this.drafts.update((lines) => changeLine(lines, key, change));
  }

  /** Le texte du champ produit : un libellé libre, sauf s'il nomme déjà la ligne. */
  type(key: string, label: string): void {
    this.replace(key, (line) => (line.label === label ? line : withFreeLabel(line, label)));
  }

  /** Garde le texte et la mesure, et ne nomme plus le produit du catalogue. */
  detach(key: string): void {
    this.replace(key, (line) => withFreeLabel(line, line.label));
  }

  chooseArticle(key: string, sku: string): void {
    const article = this.articles().find((entry) => entry.sku === sku);
    if (article !== undefined) {
      this.replace(key, (line) =>
        line.sku === sku ? line : withArticle(line, article, this.workshopId()),
      );
    }
  }

  /** Le geste groupé ; la sélection se vide. */
  assign(supplierId: string | null): void {
    const { lines, assigned, kept } = assignSupplier(
      this.drafts(),
      this.picked(),
      supplierId,
      this.suppliers(),
    );
    this.drafts.set(lines);
    this.picked.set(new Set());
    this.spoken.set(assignmentSentence(assigned, kept));
  }

  private insert(
    after: string | null,
    make: (key: string) => EventLineDraft,
    done: string,
  ): string | null {
    if (this.full()) {
      return null;
    }
    this.added += 1;
    const key = `new-${String(this.added)}`;
    this.drafts.update((lines) => insertAfter(lines, after, make(key)));
    this.spoken.set(`Ligne ${String(this.rankOf(key))} ${done}.`);
    return key;
  }

  private replace(key: string, next: (line: EventLineDraft) => EventLineDraft): void {
    this.drafts.update((lines) => lines.map((line) => (line.key === key ? next(line) : line)));
  }

  private rankOf(key: string): number {
    return this.drafts().findIndex((line) => line.key === key) + 1;
  }
}

function assignmentSentence(assigned: number, kept: number): string {
  const done = assigned === 1 ? '1 ligne modifiée.' : `${String(assigned)} lignes modifiées.`;
  if (kept === 0) {
    return done;
  }
  const left =
    kept === 1
      ? '1 produit du catalogue reste inchangé'
      : `${String(kept)} produits du catalogue restent inchangés`;
  return `${done} ${left} : seul l’atelier peut les fournir.`;
}
