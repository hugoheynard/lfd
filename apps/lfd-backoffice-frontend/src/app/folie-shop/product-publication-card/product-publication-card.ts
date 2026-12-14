import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import type { FolieShopProductView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';

/**
 * **La mise en ligne d'un produit** (`plan-catalogue.md`, § 5.6, § 5.7) : ce
 * qui manque pour publier, lu dans la vue du produit (`publicationGaps`, le
 * même calcul que la règle — aucun appel à part), publier et dépublier.
 * Publier reste proposé même avec des manques : le serveur fait foi, et son
 * refus (409, chaque manque nommé) est montré tel quel. Un produit dépublié
 * revient en brouillon, et redevient archivable. Joue ses gestes elle-même.
 */
@Component({
  selector: 'app-product-publication-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './product-publication-card.html',
  styleUrl: './product-publication-card.scss',
})
export class ProductPublicationCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly product = input.required<FolieShopProductView>();
  /** Le droit d'écrire : publier et dépublier sont des gestes. */
  readonly canManage = input(false);

  readonly changed = output();

  protected readonly busy = signal(false);

  async publish(): Promise<void> {
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Produit mis en ligne.',
      fallback: 'Le produit n’a pas pu être mis en ligne.',
      gesture: () => this.api.publish(this.product().id),
      done: () => this.changed.emit(),
    });
  }

  async unpublish(): Promise<void> {
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Produit retiré de la boutique ; il revient en brouillon.',
      fallback: 'Le produit n’a pas pu être dépublié.',
      gesture: () => this.api.unpublish(this.product().id),
      done: () => this.changed.emit(),
    });
  }
}
