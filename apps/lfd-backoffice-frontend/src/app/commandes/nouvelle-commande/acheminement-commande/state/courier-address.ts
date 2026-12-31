import { computed } from '@angular/core';
import { resolveZoneForPostalCode } from '@lfd/b2b-ui/order';
import { formatAdjustmentValue } from '@lfd/b2b-ui/pricing';
import type { DeliveryAddressView, DeliveryZoneView } from '@lfd/contracts';
import { NEW_ADDRESS, type DraftAddress } from '../../draft.store';
import { blockedDelivery, type FulfillmentChoice, type JudgedWindow } from '../fulfillment-choice';
import type { AcheminementInputs } from './acheminement-inputs';

/**
 * **L'adresse livrée** — le carnet du client d'abord, la saisie ensuite — et le secteur
 * qui la dessert.
 *
 * La zone n'est pas un choix : elle se déduit du code postal, ici comme au serveur, qui
 * la re-déduit à la passation. L'annoncer avant sert à dire le frais, et à ne pas
 * laisser partir une commande vers un secteur non desservi.
 */
export class CourierAddress {
  constructor(
    private readonly inputs: Pick<
      AcheminementInputs,
      'draft' | 'addresses' | 'canKeepAddress' | 'zones' | 'zonesUnread' | 'deliveryOffered'
    >,
  ) {}

  readonly keepAddress = computed(() => this.inputs.draft().keepAddress());

  /**
   * L'adresse sélectionnée : celle qu'on a choisie, la première du carnet sinon, et
   * {@link NEW_ADDRESS} quand le carnet est vide — la saisie s'ouvre alors d'elle-même
   * plutôt que d'afficher une liste sans option.
   */
  readonly addressId = computed(() => {
    const chosen = this.inputs.draft().addressId();
    return chosen === '' ? (this.inputs.addresses()[0]?.id ?? NEW_ADDRESS) : chosen;
  });

  readonly isNewAddress = computed(() => this.addressId() === NEW_ADDRESS);

  /** L'entrée du carnet livrée, ou `null` pour une adresse dictée. */
  readonly bookEntry = computed<DeliveryAddressView | null>(
    () => this.inputs.addresses().find((entry) => entry.id === this.addressId()) ?? null,
  );

  /** L'adresse livrée : celle du carnet, ou la saisie. */
  readonly address = computed<DraftAddress>(() => {
    const entry = this.bookEntry();
    return entry === null
      ? this.inputs.draft().address()
      : {
          ligne1: entry.ligne1,
          ligne2: entry.ligne2,
          codePostal: entry.codePostal,
          ville: entry.ville,
        };
  });

  /** Le code postal livré, sans blancs. */
  readonly postalCode = computed(() => this.address().codePostal.trim());

  /** Le carnet, puis « une autre adresse » — l'ordre du panier client. */
  readonly addressOptions = computed(() => [
    ...this.inputs.addresses().map((entry) => ({
      value: entry.id,
      label: `${entry.label || entry.ville} — ${entry.ligne1}, ${entry.codePostal}`,
    })),
    { value: NEW_ADDRESS, label: 'Une autre adresse…' },
  ]);

  readonly zone = computed<DeliveryZoneView | null>(() =>
    resolveZoneForPostalCode(this.inputs.zones(), this.postalCode()),
  );

  /** « Secteur Nord — livraison 8,00 € » (ou « livraison offerte »), `null` si la zone est inconnue. */
  readonly zoneLabel = computed<string | null>(() => {
    const zone = this.zone();
    if (zone === null) {
      return null;
    }
    const name = zone.label || zone.postalPrefixes[0] || '';
    const fee = this.inputs.deliveryOffered()
      ? 'livraison offerte'
      : `livraison ${formatAdjustmentValue(zone.fee)}`;
    return `Secteur ${name} — ${fee}`.trim();
  });

  /** Répercute un champ de la **saisie** (les champs ne s'ouvrent que sur elle). */
  patch(field: keyof DraftAddress, value: string): void {
    this.inputs.draft().patchAddress({ [field]: value });
  }

  keep(kept: boolean): void {
    this.inputs.draft().keepAddress.set(kept);
  }

  /** La livraison à cette adresse, à l'heure jugée. */
  choice(timing: JudgedWindow): FulfillmentChoice {
    if (!this.complete()) {
      return blockedDelivery(
        'Adresse de livraison incomplète — rue, code postal et ville sont requis.',
      );
    }
    const address = this.address();
    const book = this.bookEntry();
    return {
      method: 'delivery',
      pickupAddressId: null,
      deliveryAddress: {
        // Une adresse de commande ne porte pas de nom d'usage : le carnet le tient
        // pour ses propres entrées, la saisie n'en a pas.
        label: '',
        ligne1: address.ligne1.trim(),
        ligne2: address.ligne2.trim(),
        codePostal: this.postalCode(),
        ville: address.ville.trim(),
        pays: 'France',
      },
      // Décochée par défaut, et sans effet sur une entrée du carnet : c'est un geste
      // explicite, pas une conséquence d'avoir tapé une adresse.
      saveToBook: this.inputs.canKeepAddress() && this.isNewAddress() && this.keepAddress(),
      ...(book === null ? {} : { bookAddressId: book.id }),
      window: timing.window,
      issue:
        this.zone() === null && !this.inputs.zonesUnread()
          ? `Aucune tournée ne dessert le ${this.postalCode()} — choisissez le retrait.`
          : timing.issue,
    };
  }

  private complete(): boolean {
    const address = this.address();
    return address.ligne1.trim() !== '' && this.postalCode() !== '' && address.ville.trim() !== '';
  }
}
