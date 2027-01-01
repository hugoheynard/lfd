import { Component, computed, input, output } from '@angular/core';
import type { InvoiceRecapEntityView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldListboxComponent } from 'fold-ng';

import { periodLabel } from '../../issued-invoice-format';
import { ALL_MONTHS, currentMonth, type RecapScope } from '../recap-scope';
import { shiftMonth } from '../recap-wording';

const ALL_ENTITIES = '';

/**
 * **Ce que le récap montre** : l'entité émettrice, et un mois à la fois ou tous
 * les mois à la suite. L'entité ne se choisit que s'il y en a plusieurs. Le
 * mois suivant s'arrête au mois en cours : rien ne s'émet d'avance.
 */
@Component({
  selector: 'app-recap-period-bar',
  imports: [FoldButtonComponent, FoldListboxComponent],
  templateUrl: './recap-period-bar.html',
  styleUrl: './recap-period-bar.scss',
})
export class RecapPeriodBar {
  readonly scope = input.required<RecapScope>();
  readonly entity = input.required<string | null>();
  readonly entities = input.required<readonly InvoiceRecapEntityView[]>();
  /** Au téléphone : des cibles de 44 px, et le mois au milieu. */
  readonly touch = input(false);
  readonly scopeChange = output<RecapScope>();
  readonly entityChange = output<string | null>();

  protected readonly allMonths = computed(() => this.scope() === ALL_MONTHS);
  protected readonly monthLabel = computed(() => periodLabel(this.scope()));
  protected readonly atCurrentMonth = computed(() => this.scope() >= currentMonth());
  /** Une entité choisie reste montrée, même seule : sans quoi on ne pourrait plus la quitter. */
  protected readonly showEntities = computed(
    () => this.entities().length > 1 || this.entity() !== null,
  );
  protected readonly entityOptions = computed(() => [
    { value: ALL_ENTITIES, label: 'Toutes' },
    ...this.entities().map(({ legalEntityId, name }) => ({ value: legalEntityId, label: name })),
  ]);
  protected readonly entityValue = computed(() => this.entity() ?? ALL_ENTITIES);

  protected step(by: number): void {
    this.scopeChange.emit(shiftMonth(this.scope(), by));
  }

  protected toggleAll(): void {
    this.scopeChange.emit(this.allMonths() ? currentMonth() : ALL_MONTHS);
  }

  protected chooseEntity(value: string): void {
    this.entityChange.emit(value === ALL_ENTITIES ? null : value);
  }
}
