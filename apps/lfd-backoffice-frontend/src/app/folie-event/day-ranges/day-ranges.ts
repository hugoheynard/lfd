import { booleanAttribute, ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import type { FolieEventDayRange } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldDateComponent } from 'fold-ng';

const EMPTY: FolieEventDayRange = { startsOn: '', endsOn: '' };

/**
 * **Des plages de jours**, l'une sous l'autre : les périodes d'un événement récurrent, ou ses
 * exceptions. `lastDayOptional` : sans dernier jour, la plage ne dure qu'un jour.
 */
@Component({
  selector: 'app-fe-day-ranges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDateComponent],
  templateUrl: './day-ranges.html',
  styleUrl: './day-ranges.scss',
})
export class DayRanges {
  readonly ranges = model.required<readonly FolieEventDayRange[]>();
  /** Ce que dit chaque plage : « Période », « Sauf ». */
  readonly name = input.required<string>();
  readonly addLabel = input.required<string>();
  /** Une plage au moins : la dernière ne se retire pas. */
  readonly required = input(false, { transform: booleanAttribute });
  readonly lastDayOptional = input(false, { transform: booleanAttribute });

  add(): void {
    this.ranges.update((ranges) => [...ranges, EMPTY]);
  }

  set(index: number, change: Partial<FolieEventDayRange>): void {
    this.ranges.update((ranges) =>
      ranges.map((range, i) => (i === index ? { ...range, ...change } : range)),
    );
  }

  remove(index: number): void {
    this.ranges.update((ranges) => ranges.filter((_, i) => i !== index));
  }

  protected removable(): boolean {
    return !this.required() || this.ranges().length > 1;
  }
}
