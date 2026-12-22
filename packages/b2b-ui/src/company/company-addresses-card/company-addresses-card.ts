import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  BillingAddressView,
  DeliveryAddressView,
  DeliveryContact,
  GpsPoint,
  WindowMode,
} from '@lfd/contracts';
import type { OfferedPickup } from '../fulfillment-preference.model';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldPageSectionComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { AddressView } from '../../address/address-view/address-view';
import type { PostalAddress } from '../../address/address.model';
import { postalFrom } from '../postal-draft.model';
import {
  deadlineRows,
  exactTimeRows,
  formatDeliveryContact,
  formatGps,
  gpsMapUrl,
  hasPreferredDeadline,
  hasPreferredSlot,
  slotRows,
  type WindowRow,
} from '../delivery-format';

/**
 * Section **Adresses** d'une société — présentation pure. Une facturation
 * (unique) et des adresses de livraison (dépliables : créneaux hebdo, contact,
 * note, GPS). Prend directement les vues de fil `@lfd/contracts` ; l'expansion
 * et la confirmation de suppression sont de l'état d'UI local, portés ici. Les
 * mutations (via panneau/service) restent au container, atteint par intentions.
 */
@Component({
  selector: 'lfd-company-addresses-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    AddressView,
    FoldPageSectionComponent,
    FoldCardComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldIconComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldInlineConfirmComponent,
    FoldCalloutComponent,
    FoldPopoverTriggerDirective,
  ],
  templateUrl: './company-addresses-card.html',
  styleUrl: './company-addresses-card.scss',
})
export class CompanyAddressesCard {
  /**
   * L'adresse de facturation est-elle rendue ici ? La fiche du back-office la
   * montre avec le règlement, à part des adresses de livraison.
   */
  readonly showBilling = input(true);
  /** L'adresse de facturation, ou `null` si non renseignée. */
  readonly billing = input<BillingAddressView | null>(null);
  /**
   * Le nom du compte dont l'adresse de facturation est REPRISE (un site qui
   * suit la facturation de son principal), ou `null`. Renseigné, le bloc
   * facturation passe en lecture : `billing` est alors celle de ce compte.
   */
  readonly billingCarriedBy = input<string | null>(null);
  /** Les adresses de livraison. */
  readonly deliveries = input.required<readonly DeliveryAddressView[]>();
  /** Le gestionnaire peut éditer / ajouter / supprimer. */
  readonly canManage = input(false);

  /**
   * Le socle de signature de la société — ce dont une adresse hérite quand elle
   * ne déroge pas.
   */
  readonly signatureFloor = input(false);
  /**
   * Afficher le bloc **livraison**. `false` quand le service de livraison n'existe
   * pas encore (pièce `hidden` en config) — la carte ne montre alors que la
   * facturation, sur les deux surfaces (client + admin).
   */
  readonly showDeliveries = input(true);
  /**
   * Le **point de retrait présélectionné** pour ce client (`preselectedPickupId`
   * — son préféré, sinon le seul ouvert, 2026-10-15), ou `null` si aucun ne
   * s'impose. Lecture seule — les points se règlent côté staff (Réglages ›
   * Sites), jamais ici.
   */
  readonly pickup = input<OfferedPickup | null>(null);
  /**
   * Afficher le bloc **point de retrait**. `true` quand la livraison est masquée
   * (le retrait est alors l'acheminement) — complémentaire de `showDeliveries`.
   */
  readonly showPickup = input(false);
  /**
   * Le réglage général « créneau ou échéance » (CA-D2) : une adresse qui
   * n'en déroge pas montre ce dont elle hérite — ses échéances, ou ses
   * créneaux.
   */
  readonly globalWindowMode = input<WindowMode>('deadline');
  /**
   * Les adresses dont la zone de livraison **génère** ses fenêtres (plan
   * `fenetres-de-livraison.md`, D2) : celles du commercial n'y sont plus
   * proposées, et s'affichent grisées. Elles restent enregistrées (D3). Vide
   * par défaut.
   */
  readonly replacedWindowsAddressIds = input<ReadonlySet<string>>(new Set<string>());

  /** Éditer la facturation. */
  readonly editBilling = output<void>();
  /** Ajouter une adresse de livraison. */
  readonly addDelivery = output<void>();
  /** Éditer une adresse de livraison (ou compléter ses instructions). */
  readonly editDelivery = output<DeliveryAddressView>();
  /** Définir une adresse comme livraison par défaut. */
  readonly setDefault = output<DeliveryAddressView>();
  /** Supprimer une adresse de livraison (confirmé). */
  readonly remove = output<DeliveryAddressView>();
  /**
   * Ouvrir la procédure de livraison d'une adresse. Proposé aussi hors
   * `canManage` quand la procédure existe : la consulter n'est pas la gérer,
   * et c'est au conteneur de l'ouvrir en lecture seule.
   */
  readonly openProcedure = output<DeliveryAddressView>();

  /**
   * Ce que la section contient **vraiment**.
   *
   * La phrase était écrite en dur — « une adresse de facturation, une ou
   * plusieurs adresses de livraison » — alors que le bloc livraison disparaît
   * quand le service n'existe pas encore. Elle annonçait des cartes que
   * personne ne verrait, sur l'écran même où l'on cherche ce qui manque.
   */
  protected readonly description = computed(() => {
    if (!this.showBilling()) {
      return this.showDeliveries()
        ? 'Les adresses où ce client se fait livrer.'
        : 'Le point où ce client retire ses commandes.';
    }
    if (this.showDeliveries()) {
      return 'Une adresse de facturation, une ou plusieurs adresses de livraison.';
    }
    return this.showPickup()
      ? 'Une adresse de facturation, et le point où ce client retire ses commandes.'
      : 'Celle qui figure sur les factures de ce client.';
  });

  /** Rien que la facturation : un seul sujet, donc une seule carte. */
  protected readonly billingAlone = computed(
    () => this.showBilling() && !this.showDeliveries() && !this.showPickup(),
  );

  /** Le titre nomme le seul sujet rendu, quand il n'y en a qu'un. */
  protected readonly title = computed(() => {
    if (!this.showBilling()) {
      return this.showDeliveries() ? 'Adresses de livraison' : 'Point de retrait';
    }
    return this.showDeliveries() || this.showPickup() ? 'Adresses' : 'Adresse de facturation';
  });

  /** Adresse dont la confirmation de suppression est ouverte (état UI local). */
  protected readonly confirmingId = signal<string | null>(null);
  /** Adresse dont le détail de livraison est déplié (état UI local). */
  protected readonly expandedId = signal<string | null>(null);

  /** La vue de fil, dans la langue neutre du composant d'adresse. */
  protected postal(view: BillingAddressView): PostalAddress {
    return postalFrom(view);
  }

  /**
   * Idem, mais avec la ville en nom d'usage à défaut d'étiquette : dans une
   * liste, une carte sans titre ne se distingue pas de sa voisine.
   */
  protected named(view: BillingAddressView): PostalAddress {
    return { ...postalFrom(view), label: view.label || view.ville };
  }

  /**
   * Commandable seulement si une heure de livraison est proposée : celles de
   * sa zone quand elle les génère (elles remplacent celles de l'adresse), sinon
   * un créneau ou une échéance préférée inscrits par le commercial.
   */
  protected isUsable(address: DeliveryAddressView): boolean {
    return (
      this.windowsReplaced(address) ||
      hasPreferredSlot(address.specs) ||
      hasPreferredDeadline(address.specs.deadlines)
    );
  }

  /** L'adresse se demande-t-elle par échéance ? La sienne, sinon le réglage général. */
  protected byDeadline(address: DeliveryAddressView): boolean {
    return (address.specs.windowMode ?? this.globalWindowMode()) === 'deadline';
  }

  /** L'adresse est-elle livrée à heure précise ? */
  protected atExactTime(address: DeliveryAddressView): boolean {
    return address.specs.windowMode === 'exact';
  }

  protected exactTimes(address: DeliveryAddressView): readonly WindowRow[] {
    return exactTimeRows(address.specs.deadlines);
  }

  /**
   * Ses fenêtres sont-elles remplacées par celles de sa zone ? Jamais ses
   * heures précises : la zone n'en génère pas.
   */
  protected windowsReplaced(address: DeliveryAddressView): boolean {
    return !this.atExactTime(address) && this.replacedWindowsAddressIds().has(address.id);
  }

  protected deadlines(address: DeliveryAddressView): readonly WindowRow[] {
    return deadlineRows(address.specs.deadlines);
  }

  /** Les créneaux préférés, plusieurs par ligne (CA3b). */
  protected slots(address: DeliveryAddressView): readonly WindowRow[] {
    return slotRows(address.specs);
  }

  protected contactName(contact: DeliveryContact): string {
    return formatDeliveryContact(contact);
  }

  protected gpsText(gps: GpsPoint): string {
    return formatGps(gps);
  }

  protected gpsLink(gps: GpsPoint): string {
    return gpsMapUrl(gps);
  }

  /** « Procédure de livraison · 3 étapes » — lu seulement quand N > 0. */
  protected procedureLine(address: DeliveryAddressView): string {
    const count = address.procedureStepCount;
    return `Procédure de livraison · ${count} ${count > 1 ? 'étapes' : 'étape'}`;
  }

  protected toggleDetails(address: DeliveryAddressView): void {
    this.expandedId.update((id) => (id === address.id ? null : address.id));
  }

  /** Supprimable sauf si c'est la seule adresse par défaut restante. */
  protected canRemove(address: DeliveryAddressView): boolean {
    return !(address.isDefault && this.deliveries().length === 1);
  }

  protected askRemove(address: DeliveryAddressView): void {
    this.confirmingId.set(address.id);
  }

  protected confirmRemove(address: DeliveryAddressView): void {
    this.confirmingId.set(null);
    this.remove.emit(address);
  }

  /**
   * Ce qu'une adresse dit de la signature, une fois l'héritage résolu — ou
   * `null` quand il n'y a rien à signaler.
   *
   * Trois cas se rendent, un se tait :
   * - elle exige, par héritage → on nomme la source, sinon on croit que
   *   quelqu'un l'a décidé pour CETTE adresse ;
   * - elle exige, de son propre chef → la ligne d'avant ;
   * - elle DÉROGE quand la société exige → c'est l'exception, et c'est
   *   justement ce qu'un dossier client doit montrer sans qu'on aille le
   *   chercher ;
   * - elle n'exige rien et n'hérite rien → silence. Écrire « non exigée » sur
   *   chaque adresse noierait le seul cas qui compte.
   */
  protected signatureLine(own: boolean | null): string | null {
    const floor = this.signatureFloor();
    if (own === null) {
      return floor ? 'Signature exigée à la remise · préférence société' : null;
    }
    if (own) {
      return 'Signature exigée à la remise';
    }
    return floor ? 'Signature NON exigée ici — la société l’exige ailleurs' : null;
  }
}
