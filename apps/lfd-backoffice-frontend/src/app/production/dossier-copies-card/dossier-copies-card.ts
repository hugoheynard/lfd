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
import {
  MAX_DOSSIER_COPIES,
  type ProductionDisplayView,
  type ProductionDossierCopyCounts,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { ProductionSettingsService } from '../production-settings.service';
import {
  activePartsOf,
  DOSSIER_PART_LABELS,
  isCopyCount,
  isRemovablePart,
  partToggle,
} from '../dossier-parts';

type CopyPart = keyof ProductionDossierCopyCounts;
type CopyDraft = Readonly<Record<CopyPart, number | null>>;

/**
 * **Les parties du dossier du jour et leurs exemplaires** — lesquelles la
 * maison tire (Hugo, 2026-12-17), et combien de fois chaque document sort. Une
 * case s'enregistre d'un geste ; les nombres, ensemble, par le bouton. La fenêtre d'impression part de ces nombres, et le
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
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './dossier-copies-card.html',
  styleUrl: './dossier-copies-card.scss',
})
export class DossierCopiesCard {
  private readonly api = inject(ProductionSettingsService);

  readonly copies = input.required<ProductionDossierCopyCounts>();
  readonly display = input.required<ProductionDisplayView>();
  readonly canWrite = input.required<boolean>();
  /** Après un enregistrement accepté : le parent relit. */
  readonly saved = output();

  protected readonly parts = DOSSIER_PART_LABELS;
  protected readonly max = MAX_DOSSIER_COPIES;
  protected readonly removable = isRemovablePart;

  /** Les parties que la maison tire. */
  protected readonly active = computed(() => activePartsOf(this.display()));
  /** Par l'identité de l'ensemble : un refus en remet un neuf, et la case revient à l'état servi. */
  protected readonly shown = linkedSignal(() => [this.active()]);

  /** Les nombres servis ; une relecture qui rend les mêmes garde la saisie en cours. */
  private readonly served = computed(() => this.copies(), { equal: sameCounts });
  /** La saisie, repartie de l'état servi quand il change. */
  protected readonly draft = linkedSignal<CopyDraft>(() => ({ ...this.served() }));
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Les neuf nombres valides, ou `null` : un champ vide ou hors de 1 à 5. */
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

  /** Activer ou retirer une partie : le geste part seul. */
  protected async toggle(part: CopyPart, active: boolean): Promise<void> {
    if (!this.canWrite() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    const display = this.display();
    try {
      await this.api.saveDisplay({
        showSubcategories: display.showSubcategories,
        ...partToggle(display, part, active),
      });
      this.saved.emit();
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'La partie n’a pas pu être enregistrée.'));
      this.shown.set([new Set(this.active())]);
    } finally {
      this.busy.set(false);
    }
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

function sameCounts(
  left: ProductionDossierCopyCounts,
  right: ProductionDossierCopyCounts,
): boolean {
  return DOSSIER_PART_LABELS.every(({ part }) => left[part] === right[part]);
}

/** Les neuf nombres, ou `null` dès qu'un champ est vide ou hors de 1 à 5. */
function countsOf(draft: CopyDraft): ProductionDossierCopyCounts | null {
  const {
    cover,
    recap,
    calendar,
    orders,
    pickupTable,
    deliveryNotes,
    resupplies,
    functionSheets,
    crates,
  } = draft;
  if (
    isCopyCount(cover) &&
    isCopyCount(recap) &&
    isCopyCount(calendar) &&
    isCopyCount(orders) &&
    isCopyCount(pickupTable) &&
    isCopyCount(deliveryNotes) &&
    isCopyCount(resupplies) &&
    isCopyCount(functionSheets) &&
    isCopyCount(crates)
  ) {
    return {
      cover,
      recap,
      calendar,
      orders,
      pickupTable,
      deliveryNotes,
      resupplies,
      functionSheets,
      crates,
    };
  }
  return null;
}
