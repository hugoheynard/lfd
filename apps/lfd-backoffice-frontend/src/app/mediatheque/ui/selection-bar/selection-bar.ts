import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FoldButtonComponent, FoldInputComponent } from 'fold-ng';

import { BatchTagging } from '../../gestures/batch-tagging';
import { counted, imagesLabel } from '../../rules/media-wording';
import { ImageSelection } from '../../state/image-selection';
import { TagEditor } from '../../state/tag-editor';
import { TagPaletteStore } from '../../state/tag-palette';
import { TagChip } from '../tag-chip/tag-chip';

/**
 * **La barre de sélection** — tout cocher, puis poser des mots-clés d'un coup.
 *
 * Repliée à un bouton tant que rien n'est coché ; ensuite elle reste collée en
 * haut, parce qu'on coche en défilant.
 */
@Component({
  selector: 'app-selection-bar',
  imports: [FoldButtonComponent, FoldInputComponent, TagChip],
  templateUrl: './selection-bar.html',
  styleUrl: './selection-bar.scss',
  host: { '[class.active]': 'selection.count() > 0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionBar {
  protected readonly selection = inject(ImageSelection);
  protected readonly tagging = inject(BatchTagging);
  private readonly palette = inject(TagPaletteStore);

  protected readonly editor = new TagEditor(() => this.palette.words());

  protected readonly summary = computed(() =>
    counted(this.selection.count(), 'image sélectionnée', 'images sélectionnées'),
  );
  /** Ce qui partira : les mots retenus, et celui qu'on n'a pas validé par Entrée. */
  private readonly pending = computed(() => {
    const written = this.editor.written();
    return [...new Set([...this.editor.tags(), ...(written === '' ? [] : [written])])];
  });
  protected readonly ready = computed(
    () => this.pending().length > 0 && this.tagging.progress() === null,
  );
  protected readonly action = computed(() => {
    const progress = this.tagging.progress();
    return progress === null
      ? `Poser sur ${imagesLabel(this.selection.count())}`
      : `${String(progress.done)} sur ${String(progress.total)}…`;
  });

  /** Les mots restent en place après un refus : « Poser » reprend les images cochées. */
  protected async apply(): Promise<void> {
    if (await this.tagging.apply(this.pending())) {
      this.editor.reset([]);
    }
  }

  protected clear(): void {
    this.selection.clear();
    this.editor.reset([]);
  }
}
