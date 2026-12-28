import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import { FoldCalloutComponent, FoldNumberInputComponent } from "fold-ng";

import { evenSizes, MAX_SECTIONS, sectionName } from "../model/table-sections";

/**
 * **Découper une grande table pour plusieurs groupes.** On dit combien de parties,
 * puis combien de places a chacune ; la dernière prend ce qui reste.
 */
@Component({
  selector: "lfd-table-sections-field",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldNumberInputComponent],
  templateUrl: "./table-sections-field.html",
  styleUrl: "./table-sections-field.scss",
})
export class TableSectionsField {
  readonly seats = input.required<number>();
  /** Les places de chaque partie ; moins de deux : d'un seul tenant. */
  readonly sizes = input.required<readonly number[]>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<readonly number[]>();

  protected readonly most = computed(() => Math.min(MAX_SECTIONS, this.seats()));
  protected readonly count = computed(() => Math.max(1, this.sizes().length));
  protected readonly parts = computed(() =>
    this.sizes().map((size, index, all) => ({
      name: sectionName(index + 1),
      number: index + 1,
      size,
      last: index === all.length - 1,
    })),
  );
  protected readonly overfull = computed(() => this.sizes().some((size) => size < 1));

  split(parts: number | null): void {
    if (parts !== null && parts >= 1 && parts <= this.most()) {
      this.changed.emit(parts === 1 ? [] : evenSizes(this.seats(), parts));
    }
  }

  resize(at: number, size: number | null): void {
    const sizes = this.sizes().map((held, index) => (index === at ? (size ?? 0) : held));
    const others = sizes.slice(0, -1).reduce((sum, held) => sum + held, 0);
    this.changed.emit([...sizes.slice(0, -1), this.seats() - others]);
  }
}
