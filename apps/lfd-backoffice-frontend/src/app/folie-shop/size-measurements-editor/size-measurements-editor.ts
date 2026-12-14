import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopMeasurementInput,
  FolieShopMeasurementView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { draftOf, inputOf, type LocalizedDraft } from '../data/localized-draft';

/** Une ligne du guide en cours de saisie. Seul le français du nom s'édite ici. */
export interface MeasurementDraft {
  readonly name: LocalizedDraft;
  readonly minMm: number | null;
  readonly maxMm: number | null;
}

function draftsOf(measurements: readonly FolieShopMeasurementView[]): MeasurementDraft[] {
  return measurements.map((measurement) => ({
    name: draftOf(measurement.name),
    minMm: measurement.minMm,
    // Une valeur exacte (`min === max`) se saisit sans maximum.
    maxMm: measurement.maxMm === measurement.minMm ? null : measurement.maxMm,
  }));
}

/**
 * La ligne telle que l'API la reçoit, ou `null` si elle est incomplète (un
 * nom ou un minimum manquant). Un minimum qui dépasse le maximum part tel quel :
 * le domaine le refuse, dans ses mots.
 */
export function measurementInputOf(draft: MeasurementDraft): FolieShopMeasurementInput | null {
  if (draft.name.fr.trim() === '' || draft.minMm === null) {
    return null;
  }
  return {
    name: inputOf(draft.name),
    minMm: draft.minMm,
    ...(draft.maxMm === null ? {} : { maxMm: draft.maxMm }),
  };
}

/**
 * **Le guide des mesures d'une taille** (`plan-catalogue.md`, § 5.1) : tour de
 * poitrine, longueur… en millimètres, une valeur exacte ou une fourchette. La
 * liste entière remplace le guide à l'enregistrement.
 *
 * Seul le nom français s'édite ici ; les traductions d'une mesure existante
 * sont conservées telles quelles.
 */
@Component({
  selector: 'app-size-measurements-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './size-measurements-editor.html',
  styleUrl: './size-measurements-editor.scss',
})
export class SizeMeasurementsEditor {
  /** Le code de la taille, pour nommer les champs. */
  readonly code = input.required<string>();
  readonly measurements = input.required<readonly FolieShopMeasurementView[]>();
  readonly readOnly = input(false);
  readonly saving = input(false);

  readonly save = output<readonly FolieShopMeasurementInput[]>();

  /** Publique pour que la spec joue la saisie sans le DOM de fold. */
  readonly rows = signal<readonly MeasurementDraft[]>([]);

  protected readonly payload = computed<readonly FolieShopMeasurementInput[] | null>(() => {
    const inputs = this.rows().map(measurementInputOf);
    return inputs.every((row) => row !== null) ? inputs.filter((row) => row !== null) : null;
  });

  constructor() {
    effect(() => this.rows.set(draftsOf(this.measurements())));
  }

  add(): void {
    this.rows.update((rows) => [
      ...rows,
      { name: { fr: '', en: '', it: '' }, minMm: null, maxMm: null },
    ]);
  }

  removeAt(index: number): void {
    this.rows.update((rows) => rows.filter((_, at) => at !== index));
  }

  setName(index: number, fr: string): void {
    this.patch(index, (row) => ({ ...row, name: { ...row.name, fr } }));
  }

  setMin(index: number, minMm: number | null): void {
    this.patch(index, (row) => ({ ...row, minMm }));
  }

  setMax(index: number, maxMm: number | null): void {
    this.patch(index, (row) => ({ ...row, maxMm }));
  }

  submit(): void {
    const payload = this.payload();
    if (payload !== null && !this.saving()) {
      this.save.emit(payload);
    }
  }

  private patch(index: number, change: (row: MeasurementDraft) => MeasurementDraft): void {
    this.rows.update((rows) => rows.map((row, at) => (at === index ? change(row) : row)));
  }
}
