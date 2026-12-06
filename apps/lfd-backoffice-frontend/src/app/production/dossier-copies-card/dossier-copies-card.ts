import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MAX_DOSSIER_COPIES, type ProductionDossierCopyCounts } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { ProductionSettingsService } from '../production-settings.service';
import { DOSSIER_PART_LABELS, isCopyCount } from '../dossier-parts';

type CopyPart = keyof ProductionDossierCopyCounts;
type CopyDraft = Readonly<Record<CopyPart, number | null>>;

/**
 * **Les exemplaires du dossier du jour** — combien de fois chaque document
 * d'une partie sort. La fenêtre d'impression part de ces nombres, et le
 * dossier rangé à l'arrêt les applique : c'est le papier de référence de
 * l'atelier. Un dossier déjà rangé garde les nombres de son premier tirage.
 */
@Component({
  selector: 'app-dossier-copies-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './dossier-copies-card.html',
  styleUrl: './dossier-copies-card.scss',
})
export class DossierCopiesCard {
  private readonly api = inject(ProductionSettingsService);

  readonly copies = input.required<ProductionDossierCopyCounts>();
  readonly canWrite = input.required<boolean>();
  /** Après un enregistrement accepté : le parent relit. */
  readonly saved = output();

  protected readonly parts = DOSSIER_PART_LABELS;
  protected readonly max = MAX_DOSSIER_COPIES;

  /** La saisie, repartie de l'état servi à chaque relecture. */
  protected readonly draft = linkedSignal<CopyDraft>(() => ({ ...this.copies() }));
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Les huit nombres valides, ou `null` : un champ vide ou hors de 1 à 5. */
  private readonly valid = computed(() => countsOf(this.draft()));

  protected readonly dirty = computed(() =>
    this.parts.some(({ part }) => this.draft()[part] !== this.copies()[part]),
  );
  protected readonly canSave = computed(
    () => this.canWrite() && !this.busy() && this.dirty() && this.valid() !== null,
  );

  protected set(part: CopyPart, value: number | null): void {
    this.draft.update((draft) => ({ ...draft, [part]: value }));
  }

  protected async save(): Promise<void> {
    const counts = this.valid();
    if (counts === null || !this.canSave()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await this.api.saveDossierCopies(counts);
      this.saved.emit();
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(error, 'Les exemplaires du dossier n’ont pas pu être enregistrés.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}

/** Les huit nombres, ou `null` dès qu'un champ est vide ou hors de 1 à 5. */
function countsOf(draft: CopyDraft): ProductionDossierCopyCounts | null {
  const { cover, recap, calendar, orders, deliveryNotes, resupplies, functionSheets, crates } =
    draft;
  if (
    isCopyCount(cover) &&
    isCopyCount(recap) &&
    isCopyCount(calendar) &&
    isCopyCount(orders) &&
    isCopyCount(deliveryNotes) &&
    isCopyCount(resupplies) &&
    isCopyCount(functionSheets) &&
    isCopyCount(crates)
  ) {
    return { cover, recap, calendar, orders, deliveryNotes, resupplies, functionSheets, crates };
  }
  return null;
}
