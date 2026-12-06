import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldIdService,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

/**
 * **Une pastille du mode d'aide** du planificateur : un numéro d'étape posé
 * DANS le flux de sa zone — jamais par-dessus un texte ou un contrôle — et son
 * explication.
 *
 * L'explication s'ouvre au survol, au focus ou au toucher, se ferme quand on
 * s'en va ou sur Échap ; elle est reliée à la pastille (`aria-describedby`).
 * Elle vit dans un `fold-popover` (couche du dessus, positionnement fold) ; le
 * clic n'y bascule pas — il ouvre, pour qu'un toucher après le focus ne la
 * referme pas aussitôt.
 */
@Component({
  selector: 'app-planner-help-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldPopoverComponent, FoldPopoverTriggerDirective],
  templateUrl: './planner-help-mark.html',
  styleUrl: './planner-help-mark.scss',
})
export class PlannerHelpMark {
  readonly step = input.required<number>();
  /** « Aide, étape 3 : Un jour » — le nom de la pastille. */
  readonly label = input.required<string>();
  readonly text = input.required<string>();

  protected readonly open = signal(false);
  protected readonly explanationId = inject(FoldIdService).next('planner-help');
  protected readonly name = computed(() => this.label());

  protected show(event?: Event): void {
    // Le popover basculerait au clic : ici, un clic ouvre seulement.
    event?.stopPropagation();
    this.open.set(true);
  }

  protected hide(): void {
    this.open.set(false);
  }
}
