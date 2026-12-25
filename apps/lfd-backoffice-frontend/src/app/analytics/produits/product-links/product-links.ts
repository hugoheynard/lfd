import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface ProductLink {
  readonly sku: string;
  readonly name: string;
}

/**
 * **Des produits à ouvrir, en toutes lettres** sous un graphique : un dessin ne
 * se parcourt ni au clavier ni au lecteur d'écran.
 */
@Component({
  selector: 'app-product-links',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-links.html',
  styleUrl: './product-links.scss',
})
export class ProductLinks {
  readonly products = input.required<readonly ProductLink[]>();
  readonly limit = input(8);
  readonly picked = output<string>();

  protected readonly shown = computed(() => this.products().slice(0, this.limit()));
  protected readonly hidden = computed(() => this.products().length - this.shown().length);
}
