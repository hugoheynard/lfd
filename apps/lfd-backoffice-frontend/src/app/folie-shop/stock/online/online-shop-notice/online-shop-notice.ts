import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FoldCalloutComponent } from 'fold-ng';

/**
 * **La boutique en ligne n'existe pas encore** : le stock est prêt pour elle,
 * et personne n'y achète (`plan-stock.md`, § 7, § 12 bis). Chaque écran de la
 * vente en ligne le dit au même endroit, puis ce que cela change pour lui. Le
 * jour où elle ouvre, ce composant disparaît.
 */
@Component({
  selector: 'app-online-shop-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent],
  templateUrl: './online-shop-notice.html',
})
export class OnlineShopNotice {}
