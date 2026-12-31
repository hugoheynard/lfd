import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  untracked,
} from '@angular/core';
import { FoldViewToggleComponent, type FoldViewToggleOption } from 'fold-ng';
import {
  pickupSlots,
  type CustomerAudience,
  type DeliveryAddressView,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type FulfillmentMethod,
  type PickupAddressView,
} from '@lfd/contracts';
import { tomorrowIso, type DraftStore } from '../draft.store';
import { clockOf, currentSlotOf, isoDayOf } from '../immediate-pickup';
import { CourierAddressFields } from './courier-address-fields/courier-address-fields';
import { CourierWindowFields } from './courier-window-fields/courier-window-fields';
import { blockedDelivery, type FulfillmentChoice } from './fulfillment-choice';
import { PickupFields } from './pickup-fields/pickup-fields';
import { ShelfPickupFields } from './shelf-pickup-fields/shelf-pickup-fields';
import type { AcheminementInputs } from './state/acheminement-inputs';
import { CourierAddress } from './state/courier-address';
import { CourierDeadline } from './state/courier-deadline';
import { CourierSlots } from './state/courier-slots';
import { CourierTiming } from './state/courier-timing';
import { CourierWindow } from './state/courier-window';
import { OrderNature, SHELF_ENTRY } from './state/order-nature';
import { PickupPoint } from './state/pickup-point';
import { ShelfPickup } from './state/shelf-pickup';
import { ZoneDayAnswer } from './state/zone-day-answer';

export type { FulfillmentChoice } from './fulfillment-choice';

/**
 * **Comment la commande parvient au client** — retrait ou coursier, comme dans le
 * panier du client.
 *
 * L'équipe sait commander ce que le client sait commander : sans quoi le commercial
 * devrait raccrocher.
 *
 * **Le carnet de la société d'abord, la saisie ensuite** — l'ordre du panier
 * client. Une adresse dictée au téléphone reste une adresse de commande : elle
 * est figée dans le fil, et n'entre pas au carnet, qui se tient depuis la fiche.
 * Le carnet vide ouvre donc directement la saisie plutôt que d'immobiliser
 * l'appel.
 *
 * **Le coursier suit le réglage de l'e-commerce**, comme au panier du client :
 * fermée à la clientèle de la société — les pros pour une société active, les
 * particuliers sinon —, l'option est désactivée et la raison écrite. Le staff
 * n'a pas de passe-droit (Hugo, 2026-09-15) ; le serveur refuse de toute façon.
 *
 * **La zone n'est pas un choix** : elle se déduit du code postal livré, ici comme
 * au serveur, qui la re-déduira à la passation. L'annoncer avant sert à dire le
 * frais, et à ne pas laisser partir une commande vers un secteur non desservi.
 *
 * Ce composant porte les réglages de la page et les gestes qui touchent plusieurs
 * parties ; chaque partie (`state/`) tient ses règles, et ses champs les montrent.
 */
@Component({
  selector: 'app-acheminement-commande',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CourierAddressFields,
    CourierWindowFields,
    FoldViewToggleComponent,
    PickupFields,
    ShelfPickupFields,
  ],
  templateUrl: './acheminement-commande.html',
  styleUrl: './acheminement-commande.scss',
})
export class AcheminementCommande implements AcheminementInputs {
  /**
   * Les points que CE client peut choisir — filtrés AU SERVEUR par sa
   * clientèle (`GET /admin/pickup-addresses?companyId=`, 2026-10-15).
   */
  readonly pickups = input.required<readonly PickupAddressView[]>();
  /** Son point préféré (préférence d'acheminement), ou `null`. */
  readonly preferredPickupId = input<string | null>(null);
  /** Le carnet de livraison de la société — la défaut en tête. */
  readonly addresses = input.required<readonly DeliveryAddressView[]>();
  readonly zones = input.required<readonly DeliveryZoneView[]>();
  /** À quelles clientèles la livraison est proposée. */
  readonly deliveryAvailability =
    input.required<
      Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
    >();
  /** La clientèle de la société : `audienceOf(son statut)`, calculée par la page. */
  readonly audience = input.required<CustomerAudience>();
  /** Le brouillon de l'écran : c'est LUI qui garde le choix, pas ce composant. */
  readonly draft = input.required<DraftStore>();
  /**
   * La case « enregistrer au carnet » est-elle proposée ? Faux au comptoir : il
   * faut `b2b_companies:write`, et une case sans effet laisserait croire
   * l'adresse gardée.
   */
  readonly canKeepAddress = input(true);
  /**
   * Le point du comptoir quand le « Retrait immédiat » est proposé (lot L6) —
   * `null` ailleurs : hors comptoir, sans point ouvert dans la bande, ou sans
   * le droit de remettre.
   */
  readonly counterPlaceId = input<string | null>(null);
  /**
   * Le « Retrait boutique sur stock » est-il proposé ? Vrai à la saisie d'une
   * commande neuve seulement : la conversion d'un reliquat et la modification
   * d'une commande gardent leur marchandise, ni l'une ni l'autre ne la prend
   * en vitrine.
   */
  readonly shelfOffered = input(false);
  /**
   * Le nom du point de départ des tournées, dont la livraison sur stock prend
   * la vitrine — `null` tant qu'il n'est pas lu, ou illisible : l'écran le dit
   * alors sans nom (le serveur fige le point lui-même).
   */
  readonly shelfSourceLabel = input<string | null>(null);

  /**
   * Le port est offert d'office — la commande issue d'un reliquat (décision 7
   * du `documentation/commandes/reliquat/reliquat.md`). Le secteur reste dit, le frais devient « livraison
   * offerte ». Faux par défaut : la saisie ordinaire montre le barème.
   */
  readonly deliveryOffered = input(false);
  /**
   * L'équipe choisit échéance, créneau ou heure fixe : l'adresse libre d'un
   * particulier (Hugo, 2026-12-29). Pour une société, le mode est à l'adresse.
   */
  readonly timingChoice = input(false);
  /**
   * Le point se choisit toujours : ni présélection, ni « seul point ouvert ». La
   * page pose elle-même celui qu'elle propose, et un point fermé reste à rechoisir.
   */
  readonly explicitPickup = input(false);
  /** Les créneaux publics seuls : ceux « réservés aux pros » ne se montrent pas. */
  readonly publicSlotsOnly = input(false);
  /** Le premier créneau du point est-il proposé d'office, à confirmer ? */
  readonly proposesSlot = input(true);
  /** Le mode se choisit-il ? Faux quand la commande ne peut que se retirer. */
  readonly methodOffered = input(true);
  /** Pourquoi la livraison est fermée, quand la page le sait mieux que le réglage. */
  readonly closedReason = input<string | null>(null);
  /** Le client a-t-il un carnet d'adresses ? Sans lui, l'adresse se dicte. */
  readonly addressBook = input(true);
  /** Le complément d'une adresse dictée est-il demandé ? */
  readonly complementAsked = input(false);
  /**
   * Les zones n'ont pas pu être lues : on ne dit pas « aucune tournée ne dessert »,
   * qu'on n'en sait rien. Le serveur juge.
   */
  readonly zonesUnread = input(false);
  readonly choiceChange = output<FulfillmentChoice>();

  protected readonly nature = new OrderNature(this);
  protected readonly point = new PickupPoint(this);
  protected readonly shelf = new ShelfPickup(this, this.point);
  protected readonly address = new CourierAddress(this);
  private readonly zoneDay = new ZoneDayAnswer(this, this.nature, this.address);
  protected readonly timing = new CourierTiming(this, this.nature, this.address, this.zoneDay);
  protected readonly deadline = new CourierDeadline(this, this.address, this.timing);
  protected readonly slots = new CourierSlots(this, this.address, this.timing);
  protected readonly courierWindow = new CourierWindow(
    this,
    this.timing,
    this.deadline,
    this.slots,
  );

  /** Le premier temps, au comptoir : tout de suite. */
  protected readonly immediateOptions: readonly FoldViewToggleOption[] = [
    { value: 'immediate', icon: 'lightning', label: 'Retrait immédiat' },
  ];

  /** « Prise sur la vitrine de Labo », ou sans nom quand le départ n'est pas lu. */
  protected readonly shelfSourceLine = computed(() => {
    const label = this.shelfSourceLabel();
    return label === null
      ? 'Prise sur la vitrine du point de départ des tournées'
      : `Prise sur la vitrine de ${label}`;
  });

  protected readonly choice = computed<FulfillmentChoice>(() => {
    if (this.nature.isCourier()) {
      // Un brouillon repris peut rouvrir en coursier alors que la livraison a été
      // fermée depuis : l'option est grisée, et le choix refuse en disant pourquoi.
      const closed = this.nature.deliveryClosedReason();
      return closed === null
        ? this.address.choice(this.courierWindow.judged())
        : blockedDelivery(closed);
    }
    if (this.nature.immediate()) {
      return this.point.immediateChoice();
    }
    return this.nature.shelfEntry() ? this.shelf.choice() : this.point.choice();
  });

  constructor() {
    // Le choix vaut dès l'ouverture : l'émettre sur les seules interactions laisserait le
    // panier sans acheminement tant que le commercial ne touche à rien, le cas le plus
    // courant. Il se redit aussi quand la saisie est remplacée : elle a oublié le sien.
    effect(() => {
      this.draft().replaced();
      this.choiceChange.emit(this.choice());
    });
    // Une saisie remplacée d'un bloc emporte les frappes gardées ici : l'heure montrée
    // est toujours celle qui part.
    effect(() => {
      this.draft().replaced();
      untracked(() => {
        this.courierWindow.forget();
        this.shelf.forget();
      });
    });
    this.zoneDay.follow();
    effect(() => {
      if (
        this.proposesSlot() &&
        !this.nature.isCourier() &&
        !this.nature.immediate() &&
        !this.nature.shelfEntry() &&
        this.draft().window() === null
      ) {
        this.point.proposeFirstSlot();
      }
    });
  }

  /**
   * « Retrait immédiat » : retrait, aujourd'hui, au point du comptoir, créneau en cours.
   * Le règlement, lui, est pré-rempli par la page.
   */
  protected onImmediate(): void {
    const placeId = this.counterPlaceId();
    if (placeId === null) {
      return;
    }
    const now = new Date();
    const point = this.point.counterPoint();
    const slot = point === null ? null : currentSlotOf(pickupSlots(point.opening), clockOf(now));
    this.courierWindow.clearTyped();
    this.draft().entry.set('immediate');
    this.draft().method.set('pickup');
    this.draft().pickupId.set(placeId);
    this.draft().requestedDate.set(isoDayOf(now));
    this.draft().window.set(slot === null ? null : { start: slot.start, end: slot.end });
  }

  /**
   * Changer d'acheminement **efface la fenêtre** : une tranche de retrait n'est pas une
   * heure de livraison, et l'inverse.
   */
  protected onMethod(value: string): void {
    if (value === SHELF_ENTRY) {
      this.onShelfEntry();
      return;
    }
    const method = methodOf(value);
    if (this.draft().entry() !== 'scheduled') {
      this.backToScheduled();
    } else if (method !== this.nature.method()) {
      this.resetWindow();
    }
    this.draft().method.set(method);
  }

  /**
   * Quitter une prise sur la vitrine rend une commande programmée : demain, comme à
   * l'ouverture, et le créneau se rechoisit. Le point du comptoir n'est pas un choix ;
   * celui du retrait sur stock en est un, il reste.
   */
  private backToScheduled(): void {
    if (this.draft().entry() === 'immediate') {
      this.draft().pickupId.set('');
    }
    this.draft().entry.set('scheduled');
    this.draft().requestedDate.set(tomorrowIso());
    this.draft().dateProposed.set(true);
    this.resetWindow();
  }

  /**
   * Entrer dans la « Commande sur stock » : retrait d'abord, aujourd'hui, le point gardé,
   * et l'heure à poser — un créneau programmé ne vaut pas pour une vitrine.
   */
  private onShelfEntry(): void {
    this.resetWindow();
    this.shelf.forget();
    this.draft().entry.set('shelf');
    this.draft().method.set('pickup');
    this.draft().requestedDate.set(isoDayOf(new Date()));
    this.draft().dateProposed.set(false);
    this.draft().windowProposed.set(false);
  }

  /**
   * Retrait ou livraison, dans la commande sur stock : la fenêtre de l'un ne vaut pas
   * pour l'autre, le jour reste aujourd'hui.
   */
  protected onShelfMode(value: string): void {
    const method = methodOf(value);
    if (method === this.nature.method()) {
      return;
    }
    this.resetWindow();
    this.shelf.forget();
    this.draft().method.set(method);
  }

  protected onPickup(id: string): void {
    this.point.choose(id);
    if (this.nature.shelfEntry()) {
      this.shelf.rejudge();
    }
  }

  /** Changer d'adresse efface la fenêtre : les échéances d'un lieu ne valent pas pour un autre. */
  protected onAddress(id: string): void {
    if (id !== this.address.addressId()) {
      this.resetWindow();
    }
    this.draft().addressId.set(id);
  }

  private resetWindow(): void {
    this.draft().window.set(null);
    this.courierWindow.clearTyped();
  }
}

function methodOf(value: string): FulfillmentMethod {
  return value === 'delivery' ? 'delivery' : 'pickup';
}
