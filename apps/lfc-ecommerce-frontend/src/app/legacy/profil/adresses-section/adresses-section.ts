import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import {
  type BillingAddressView,
  type DeliveryAddressView,
  type DeliveryContact,
  deliveryOpenTo,
  instantToLocal,
} from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { CompanyAddressesCard } from '@lfd/b2b-ui/company';

import type { Company } from '../../../account/account.model';
import { canManageCompany } from '../../../account/account.model';
import { ServicePoints } from '../../../client/shop/pickup-points.store';
import { followZoneDayWindows, generatedAddressIds } from '../../../client/shop/zone-day-windows';
import { AddressesService } from '../../entreprises/addresses.service';
import { PickupAddressesService } from '../../entreprises/pickup-addresses.service';
import {
  BillingAddressPanel,
  DeliveryAddressPanel,
  type BillingAddressPanelData,
  type DeliveryAddressPanelData,
} from '@lfd/b2b-ui/company';

/**
 * Section **Adresses** d'une entreprise côté **client** — _container_ de la
 * carte présentationnelle `@lfd/b2b-ui/company`. Lit/écrit les adresses sur la
 * vraie API par entreprise (`AddressesService`), calcule la capacité
 * (gestionnaire) et câble les intentions de la carte vers le side-panel et le
 * service. La présentation (facturation + livraisons dépliables) vit dans la lib.
 */
@Component({
  selector: 'app-adresses-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CompanyAddressesCard],
  templateUrl: './adresses-section.html',
})
export class AdressesSection {
  private readonly panelHost = inject(FoldPanelHostService);
  private readonly addresses = inject(AddressesService);
  private readonly pickups = inject(PickupAddressesService);
  private readonly servicePoints = inject(ServicePoints);

  readonly company = input.required<Company>();

  protected readonly canManage = computed(() => canManageCompany(this.company().role));
  /** Masque le bloc livraison quand le back-office la ferme aux pros. */
  protected readonly deliveryHidden = computed(
    () => !deliveryOpenTo(this.servicePoints.deliveryAvailability(), 'b2b'),
  );
  /** Le point de retrait par défaut, montré à la place de la livraison masquée. */
  protected readonly preselectedPickup = this.pickups.preselectedPickup;
  protected readonly view = this.addresses.view;

  /** Contacts de l'entreprise proposés pour préremplir le contact de livraison. */
  private readonly knownContacts = computed<readonly DeliveryContact[]>(() => {
    const company = this.company();
    return [company.primaryContact, ...company.contacts].map((contact) => ({
      prenom: contact.firstName,
      nom: contact.lastName,
      telephone: contact.phone,
    }));
  });
  protected readonly billing = computed<BillingAddressView | null>(
    () => this.view()?.billing ?? null,
  );
  protected readonly deliveries = computed<readonly DeliveryAddressView[]>(
    () => this.view()?.deliveries ?? [],
  );

  /**
   * Aujourd'hui, à Paris : la source des fenêtres est celle de la zone, pas
   * d'un jour, mais la route qui la dit demande un jour.
   */
  private readonly today = instantToLocal(new Date()).day;

  /** La zone de chaque code postal livré — rien à lire quand la livraison est masquée. */
  private readonly zoneWindows = followZoneDayWindows(
    () => (this.deliveryHidden() ? [] : this.deliveries().map((address) => address.codePostal)),
    () => this.today,
  );

  /**
   * Les adresses dont la zone génère les fenêtres (plan
   * `plan-fenetres-par-zone.md`, D2) : la carte les tient pour utilisables et
   * grise les fenêtres du commercial, qu'elles ne proposent plus.
   */
  protected readonly replacedWindows = computed(() =>
    generatedAddressIds(this.deliveries(), this.today, this.zoneWindows),
  );

  constructor() {
    // Charge (ou recharge) les adresses de l'entreprise affichée.
    effect(() => this.addresses.loadFor(this.company().id));
    void this.servicePoints.hydrate();
  }

  protected editBilling(): void {
    const data: BillingAddressPanelData = {
      companyId: this.company().id,
      address: this.billing(),
    };
    this.panelHost.open(BillingAddressPanel, { data });
  }

  protected addDelivery(): void {
    const data: DeliveryAddressPanelData = {
      companyId: this.company().id,
      address: null,
      knownContacts: this.knownContacts(),
      signatureFloor: this.company().fulfillmentPreference.signatureRequired,
    };
    this.panelHost.open(DeliveryAddressPanel, { data });
  }

  protected editDelivery(address: DeliveryAddressView): void {
    const data: DeliveryAddressPanelData = {
      companyId: this.company().id,
      address,
      knownContacts: this.knownContacts(),
      signatureFloor: this.company().fulfillmentPreference.signatureRequired,
    };
    this.panelHost.open(DeliveryAddressPanel, { data });
  }

  protected setDefault(address: DeliveryAddressView): void {
    this.addresses.setDefaultDelivery(this.company().id, address.id);
  }

  protected remove(address: DeliveryAddressView): void {
    this.addresses.removeDelivery(this.company().id, address.id);
  }
}
