import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import { playProductGesture } from '../data/product-gesture';
import {
  CollectionCoverPicker,
  type CollectionCoverPickerData,
} from '../collection-cover-picker/collection-cover-picker';

/**
 * **La couverture d'une collection** (`le-catalogue.md`, § 5.11) : une image
 * de la médiathèque, choisie au geste (le fonds n'est lu qu'à ce moment), ou
 * aucune. Le domaine refuse une adresse que la médiathèque ne connaît pas.
 */
@Component({
  selector: 'app-collection-cover-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, MediaWidthPipe],
  templateUrl: './collection-cover-card.html',
  styleUrl: './collection-cover-card.scss',
})
export class CollectionCoverCard {
  private readonly api = inject(CollectionsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);

  readonly collectionId = input.required<string>();
  readonly collectionName = input.required<string>();
  readonly coverUrl = input.required<string | null>();
  readonly editable = input(false);

  readonly changed = output();

  protected readonly busy = signal(false);

  choose(): void {
    void this.panels
      .open<CollectionCoverPickerData, string>(CollectionCoverPicker, {
        data: { collectionName: this.collectionName(), currentUrl: this.coverUrl() },
      })
      .closed.then((url) => {
        if (url !== undefined && url !== this.coverUrl()) {
          void this.save(url, 'Couverture enregistrée.');
        }
      });
  }

  remove(): Promise<void> {
    return this.save(null, 'Couverture retirée.');
  }

  private save(url: string | null, success: string): Promise<void> {
    return playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success,
      fallback: 'La couverture n’a pas pu être enregistrée.',
      gesture: () => this.api.setCover(this.collectionId(), url),
      done: () => this.changed.emit(),
    });
  }
}
