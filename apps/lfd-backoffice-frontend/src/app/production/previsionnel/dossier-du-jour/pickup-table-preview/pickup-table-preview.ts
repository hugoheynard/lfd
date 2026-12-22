import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';

import { fulfillmentWindowLabel } from '../../../../shared/window-label';
import { pickupCustomerName, type PickupTableSite } from '../public-pickup-table';

/**
 * **L'aperçu du tableau des retraits particuliers** : une feuille par point
 * de retrait, comme le PDF du dossier. Rendu pur — le classement, le
 * téléphone et le règlement sont décidés ailleurs (`publicPickupTableOf`, le
 * commerce). Ni QR, ni montant.
 */
@Component({
  selector: 'app-pickup-table-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pickup-table-preview.html',
  styleUrl: './pickup-table-preview.scss',
})
export class PickupTablePreview {
  readonly sites = input.required<readonly PickupTableSite[]>();
  /** Le jour de service, déjà mis en forme par la page. */
  readonly dayLabel = input.required<string>();

  protected readonly figure = saleQuantityLabel;
  protected readonly customerName = pickupCustomerName;
  protected readonly windowLabel = fulfillmentWindowLabel;

  /** « Bûche chocolat ×14 · Comté 1,25 kg » — le récapitulatif du papier. */
  protected summaryOf(site: PickupTableSite): string {
    return site.products
      .map((product) =>
        product.saleUnit === 'weight'
          ? `${product.productName} ${saleQuantityLabel(product.quantity, product.saleUnit)}`
          : `${product.productName} ×${String(product.quantity)}`,
      )
      .join(' · ');
  }
}
