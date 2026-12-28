import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventArticleView } from '@lfd/backoffice-contracts';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import {
  breaksWorkshopRule,
  workshopOf,
  type EventLineChange,
  type EventLineDraft,
  type SupplierFacts,
} from '../event-line-draft';

/** Le choix « Sans fournisseur » : `null` y voudrait dire « rien de choisi ». */
const NOBODY = '';

/**
 * **Une ligne en saisie.** Un seul champ dit le produit : une proposition
 * retenue nomme un produit du catalogue, un texte tapé reste un libellé libre.
 * La ligne ne garde rien, chaque saisie remonte à la page.
 */
@Component({
  selector: 'app-event-line-row',
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    RouterLink,
  ],
  templateUrl: './event-line-row.html',
  styleUrl: './event-line-row.scss',
  host: {
    role: 'group',
    '[attr.aria-label]': 'name()',
    '(keydown.control.enter)': 'askBelow($event)',
    '(keydown.meta.enter)': 'askBelow($event)',
    '(keyup.tab)': 'reveal()',
    '(keyup.shift.tab)': 'reveal()',
  },
})
export class EventLineRow {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly line = input.required<EventLineDraft>();
  /** Son rang, à partir de 1. */
  readonly rank = input.required<number>();
  readonly last = input.required<boolean>();
  readonly selected = input.required<boolean>();
  readonly articles = input.required<readonly EventArticleView[]>();
  readonly suppliers = input.required<readonly SupplierFacts[]>();

  readonly changed = output<EventLineChange>();
  readonly typed = output<string>();
  readonly articleChosen = output<string>();
  /** Garder le texte, ne plus nommer le produit du catalogue. */
  readonly detached = output<void>();
  readonly selectedChange = output<boolean>();
  readonly belowAsked = output<void>();
  readonly duplicated = output<void>();
  readonly moved = output<-1 | 1>();
  readonly removed = output<void>();

  protected readonly name = computed(() => {
    const label = this.line().label.trim();
    return label === '' ? `Ligne ${String(this.rank())}` : `Ligne ${String(this.rank())}, ${label}`;
  });

  /**
   * Le libellé enregistré prime sur le nom d'aujourd'hui : relire une ligne
   * ancienne, ou un produit sorti du catalogue, ne la renomme pas.
   */
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const { sku, label } = this.line();
    const options = this.articles().map((article) => ({
      value: article.sku,
      label: article.sku === sku ? label : article.name,
    }));
    return sku === null || options.some(({ value }) => value === sku)
      ? options
      : [{ value: sku, label }, ...options];
  });

  protected readonly byWeight = computed(() => this.line().saleUnit === 'weight');
  protected readonly weight = computed(() => {
    const { quantity } = this.line();
    return this.byWeight() && quantity !== null && quantity > 0
      ? `soit ${saleQuantityLabel(quantity, 'weight')}`
      : 'au poids';
  });

  protected readonly supplierOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const own = this.line().supplierId;
    return [
      { value: NOBODY, label: 'Sans fournisseur' },
      ...this.suppliers()
        .filter(({ id, archivedAt }) => archivedAt === null || id === own)
        .map(({ id, name, archivedAt }) => ({
          value: id,
          label: archivedAt === null ? name : `${name} (archivé)`,
        })),
    ];
  });
  protected readonly supplier = computed(() => this.line().supplierId ?? NOBODY);
  protected readonly workshopId = computed(() => workshopOf(this.suppliers()));
  protected readonly needsWorkshop = computed(() =>
    breaksWorkshopRule(this.line(), this.suppliers()),
  );

  /** Le premier champ à remplir d'une ligne qu'on vient d'ajouter. */
  focusProduct(): void {
    this.host.nativeElement.querySelector<HTMLElement>('[data-line-product] input')?.focus();
    this.reveal();
  }

  /** Après un déplacement, le bouton qui vient de servir ; au bord, son voisin. */
  focusMove(offset: -1 | 1): void {
    const buttons = (direction: -1 | 1): HTMLButtonElement | null =>
      this.host.nativeElement.querySelector(
        direction === -1 ? '[data-line-up] button' : '[data-line-down] button',
      );
    const used = buttons(offset);
    (used === null || used.disabled ? buttons(offset === 1 ? -1 : 1) : used)?.focus();
    this.reveal();
  }

  /** La barre d'enregistrement colle en bas : une ligne atteinte au clavier passe au-dessus. */
  protected reveal(): void {
    this.host.nativeElement.scrollIntoView({ block: 'nearest' });
  }

  protected chooseSupplier(value: string): void {
    this.changed.emit({ supplierId: value === NOBODY ? null : value });
  }

  protected askBelow(event: Event): void {
    event.preventDefault();
    this.belowAsked.emit();
  }
}
