import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  FoldListboxComponent,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';
import { resolveZoneForPostalCode } from '@lfd/b2b-ui/order';
import { formatAdjustmentValue } from '@lfd/b2b-ui/pricing';
import { NEW_ADDRESS, tomorrowIso, type DraftAddress, type DraftStore } from '../draft.store';
import {
  clockOf,
  currentSlotOf,
  entryKindOf,
  fromTimeWindowOf,
  isoDayOf,
  nextQuarterOf,
  slotsAheadOf,
} from '../immediate-pickup';
import {
  deadlinesFor,
  deliveryOpenTo,
  exactWindowOf,
  isExactWindow,
  pickupSlots,
  preselectedPickupId,
  resolveWindowMode,
  slotsFor,
  weekdayOfDate,
} from '@lfd/contracts';
import { fulfillmentWindowLabel } from '../../../shared/window-label';
import { ZONE_DAY_WINDOWS } from '../zone-day-windows.reader';
import type {
  AddressWindowMode,
  BillingAddressPayload,
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryDayWindowsView,
  DeliveryZoneView,
  FulfillmentMethod,
  FulfillmentWindow,
  PickupAddressView,
  PickupSlot,
} from '@lfd/contracts';

/** La valeur du choix « Commande sur stock » : jamais un mode d'acheminement. */
const SHELF_ENTRY = 'shelf';

/** Comment l'heure d'un retrait sur stock se pose. */
type ShelfTiming = 'slot' | 'from';

/** Les trois façons de convenir d'une heure, sur une adresse libre. */
const TIMING_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'deadline', label: 'Échéance' },
  { value: 'slot', label: 'Créneau' },
  { value: 'exact', label: 'Heure fixe' },
];

/** Le mode qu'une heure déjà convenue dit d'elle-même. */
function timingOf(window: FulfillmentWindow): AddressWindowMode {
  if (window.start === null) {
    return 'deadline';
  }
  return isExactWindow(window) ? 'exact' : 'slot';
}

/** L'option « une autre heure » de la liste d'échéances : jamais une heure `HH:mm`. */
const OTHER_DEADLINE = '__other__';

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** La grille d'une zone qui génère ses fenêtres. */
type GeneratedDayWindows = Extract<DeliveryDayWindowsView, { source: 'generated' }>;

/** Ce que l'on demande à la zone : le code postal livré, le jour `YYYY-MM-DD`. */
interface ZoneDayAsked {
  readonly postalCode: string;
  readonly day: string;
}

function zoneDayKey(asked: ZoneDayAsked): string {
  return `${asked.postalCode}@${asked.day}`;
}

/** L'acheminement d'une commande en cours de saisie, tel que le panier l'enverra. */
export interface FulfillmentChoice {
  readonly method: FulfillmentMethod;
  readonly pickupAddressId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /**
   * L'adresse dictée doit-elle rejoindre le carnet du compte ? Vrai seulement
   * pour une **saisie** — une entrée du carnet ne s'y ajoute pas deux fois.
   */
  readonly saveToBook: boolean;
  /**
   * L'entrée du carnet livrée — absente pour une adresse dictée ou un retrait.
   * C'est elle qui porte le mode de l'adresse (créneau ou échéance) : sans
   * elle, le serveur juge la fenêtre au réglage général.
   */
  readonly bookAddressId?: string;
  /**
   * La tranche de retrait convenue. `null` = **pas encore choisie**, et
   * `issue` le dit alors — le créneau est obligatoire en retrait.
   *
   * En coursier (CA3, CA1b — 2026-10-03) : `null` quand le CARNET déclare un
   * créneau pour ce jour, que le serveur lit à partir de l'adresse ; sinon la
   * fenêtre convenue au téléphone — une échéance (`start: null`) en mode
   * échéance, un créneau en mode créneau. Une livraison sans aucune fenêtre ne
   * part plus : `issue` le dit.
   */
  readonly window: FulfillmentWindow | null;
  /** Ce qui empêche d'acheminer, en clair — `null` quand tout est en place. */
  readonly issue: string | null;
}

/**
 * **Comment la commande parvient au client** — retrait ou coursier, comme dans le
 * panier du client.
 *
 * L'écran de saisie ne proposait que le retrait, en s'appuyant sur un fait qui
 * n'en est plus un : LFC livre, ses zones se règlent dans Réglages →
 * Livraison → Zones de livraison, et le panier client offre les deux depuis le pivot « zéro friction ».
 * Un back-office qui ne sait pas commander ce que le client sait commander force
 * le commercial à raccrocher.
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
 */
@Component({
  selector: 'app-acheminement-commande',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent, FoldTimeComponent, FoldViewToggleComponent],
  templateUrl: './acheminement-commande.html',
  styleUrl: './acheminement-commande.scss',
})
export class AcheminementCommande {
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

  protected readonly method = computed(() => this.draft().method());
  protected readonly keepAddress = computed(() => this.draft().keepAddress());

  /**
   * Pourquoi le coursier est fermé, en clair — `null` quand il est proposé.
   *
   * Deux phrases parce que deux causes : une société active se heurte au
   * réglage des pros ; une société qui ne l'est pas suit les règles des
   * particuliers, et le commercial doit l'apprendre ici plutôt que chercher
   * pourquoi « les pros » sont pourtant ouverts.
   */
  protected readonly deliveryClosedReason = computed<string | null>(() => {
    const known = this.closedReason();
    if (known !== null) {
      return known;
    }
    if (deliveryOpenTo(this.deliveryAvailability(), this.audience(), 'staff')) {
      return null;
    }
    return this.audience() === 'b2b'
      ? 'La livraison n’est pas proposée aux pros (Réglages › Livraison › Zones de livraison).'
      : 'Ce client suit les règles des particuliers, que l’équipe ne peut pas livrer (Réglages › Commandes › Qui commande).';
  });

  protected readonly methods = computed<readonly FoldViewToggleOption[]>(() => [
    { value: 'pickup', icon: 'store', label: 'Retrait boutique' },
    {
      value: 'delivery',
      icon: 'truck',
      label: 'Livraison coursier',
      disabled: this.deliveryClosedReason() !== null,
    },
    // Hors du comptoir seulement : au comptoir, le client est là, et c'est le
    // Retrait immédiat (plan du retrait du jour sur stock, Q4).
    ...(this.shelfOffered() && this.counterPlaceId() === null
      ? [{ value: SHELF_ENTRY, icon: 'basket' as const, label: 'Commande sur stock' }]
      : []),
  ]);

  /**
   * **« Commande sur stock »** (décidé par Hugo le 2026-12-13) : le
   * commercial prend aujourd'hui sur une vitrine, en **retrait** — celle du
   * point où le client passera, à un créneau à venir ou « à partir de » — ou
   * en **livraison** — celle du point de départ des tournées, que le serveur
   * fige, à une fenêtre de livraison pas encore finie.
   */
  protected readonly shelfEntry = computed(
    () =>
      this.shelfOffered() &&
      entryKindOf(this.draft().entry(), this.counterPlaceId() !== null) === 'shelf',
  );

  /** La livraison sur stock : prise sur la vitrine du départ, « jetée dans le camion ». */
  protected readonly shelfDelivery = computed(() => this.shelfEntry() && this.isCourier());

  /** Le second temps de la commande sur stock : retrait ou livraison. */
  protected readonly shelfModes = computed<readonly FoldViewToggleOption[]>(() => [
    { value: 'pickup', icon: 'store', label: 'Retrait' },
    {
      value: 'delivery',
      icon: 'truck',
      label: 'Livraison',
      disabled: this.deliveryClosedReason() !== null,
    },
  ]);

  /** « Prise sur la vitrine de Labo », ou sans nom quand le départ n'est pas lu. */
  protected readonly shelfSourceLine = computed(() => {
    const label = this.shelfSourceLabel();
    return label === null
      ? 'Prise sur la vitrine du point de départ des tournées'
      : `Prise sur la vitrine de ${label}`;
  });

  /**
   * L'heure libre (« une autre heure », un créneau tapé) est-elle admise ? Pas
   * en livraison sur stock pour un pro : la saisie de l'équipe n'y admet que
   * les fenêtres inscrites sur l'adresse (`ensureRegisteredWindow`), et une
   * heure tapée serait refusée une fois le client raccroché.
   */
  protected readonly freeTimeAllowed = computed(
    () => !(this.shelfDelivery() && this.audience() === 'b2b'),
  );

  /** L'heure du moment, `HH:mm` — le seuil d'une fenêtre « pas encore finie ». */
  private nowClock(): string {
    return clockOf(new Date());
  }

  /** La valeur du choix d'acheminement : la nature « sur stock », sinon le mode. */
  protected readonly methodValue = computed(() =>
    this.shelfEntry() ? SHELF_ENTRY : this.method(),
  );

  /** Comment l'heure du retrait sur stock se pose : un créneau, ou « à partir de ». */
  protected readonly shelfTiming = signal<ShelfTiming>('slot');

  protected readonly shelfTimingOptions: readonly FoldViewToggleOption[] = [
    { value: 'slot', label: 'Un créneau' },
    { value: 'from', label: 'À partir de' },
  ];

  /** L'heure tapée pour « à partir de », `HH:mm` ou `''`. */
  protected readonly fromTime = signal('');

  /** Les créneaux du point qui ne sont pas encore finis — ceux qu'on peut promettre. */
  protected readonly shelfSlotOptions = computed(() =>
    slotsAheadOf(this.slots(), clockOf(new Date())).map((slot) => ({
      value: slot.id,
      label: `${slotLabel(slot)}${slot.access === 'pro' ? ' · réservé aux pros' : ''}`,
    })),
  );

  /** Le créneau à venir retenu, ou `''`. */
  protected readonly shelfSlotChoice = computed<string>(() => {
    const window = this.draft().window();
    if (window === null || this.shelfTiming() !== 'slot') {
      return '';
    }
    const id = idOf(window);
    return this.shelfSlotOptions().some((option) => option.value === id) ? id : '';
  });

  /** « Jusqu’à 19 h 00 » sous l'heure tapée, ou pourquoi elle ne vaut rien. */
  protected readonly fromHint = computed<string | undefined>(() => {
    const window = this.draft().window();
    if (!TIME_HHMM.test(this.fromTime())) {
      return undefined;
    }
    return window === null
      ? `Le point est fermé à ${this.fromTime()} : choisissez une heure d’ouverture.`
      : `Le client peut passer jusqu’à ${window.end}, la fermeture du point.`;
  });

  protected readonly isCourier = computed(() => this.method() === 'delivery');

  /** Le raccourci est-il choisi ? Jamais sans point du comptoir. */
  protected readonly immediate = computed(
    () => this.counterPlaceId() !== null && this.draft().entry() === 'immediate',
  );

  /** « — créneau 7 h 00 – 8 h 00 », ou rien tant qu'aucun n'est posé. */
  protected readonly immediateSlot = computed(() => {
    const window = this.draft().window();
    return window === null ? '' : ` — créneau ${fulfillmentWindowLabel(window)}`;
  });

  /** Le premier temps : tout de suite, au comptoir. */
  protected readonly immediateOptions: readonly FoldViewToggleOption[] = [
    { value: 'immediate', icon: 'lightning', label: 'Retrait immédiat' },
  ];

  /** Le point du comptoir, s'il est ouvert à ce client — la liste est déjà la sienne. */
  protected readonly counterPoint = computed<PickupAddressView | null>(
    () => this.pickups().find((point) => point.id === this.counterPlaceId()) ?? null,
  );

  /**
   * « Retrait immédiat » : retrait, aujourd'hui, au point du comptoir, créneau
   * en cours. Le règlement, lui, est pré-rempli par la page.
   */
  protected onImmediate(): void {
    const placeId = this.counterPlaceId();
    if (placeId === null) {
      return;
    }
    const now = new Date();
    const point = this.pickups().find((entry) => entry.id === placeId);
    const slot =
      point === undefined ? null : currentSlotOf(pickupSlots(point.opening), clockOf(now));
    this.resetWindow();
    this.draft().entry.set('immediate');
    this.draft().method.set('pickup');
    this.draft().pickupId.set(placeId);
    this.draft().requestedDate.set(isoDayOf(now));
    this.draft().window.set(slot === null ? null : { start: slot.start, end: slot.end });
  }

  /**
   * Le point choisi, sinon la présélection de la boutique — le préféré du
   * client, sinon le seul ouvert (`preselectedPickupId`, Hugo 2026-10-15) —,
   * sinon AUCUN : il n'y a plus de point par défaut, le commercial choisit.
   */
  protected readonly pickup = computed<PickupAddressView | null>(() => {
    const points = this.pickups();
    const chosen = points.find((point) => point.id === this.draft().pickupId());
    if (chosen !== undefined) {
      return chosen;
    }
    if (this.explicitPickup()) {
      return null;
    }
    // Au comptoir, le point où l'on se tient est le bon réglage par défaut
    // (Hugo, 2026-11-03) ; ailleurs, la présélection de la boutique.
    const here = points.find((point) => point.id === this.counterPlaceId());
    if (here !== undefined) {
      return here;
    }
    const preselected = preselectedPickupId(points, this.preferredPickupId());
    return points.find((point) => point.id === preselected) ?? null;
  });

  /**
   * L'adresse sélectionnée : celle qu'on a choisie, la première du carnet sinon,
   * et {@link NEW_ADDRESS} quand le carnet est vide — la saisie s'ouvre alors
   * d'elle-même plutôt que d'afficher une liste sans option.
   */
  protected readonly addressId = computed(() => {
    const chosen = this.draft().addressId();
    if (chosen !== '') {
      return chosen;
    }
    return this.addresses()[0]?.id ?? NEW_ADDRESS;
  });

  protected readonly isNewAddress = computed(() => this.addressId() === NEW_ADDRESS);

  /** L'adresse livrée : celle du carnet, ou la saisie. */
  protected readonly address = computed<DraftAddress>(() => {
    const book = this.addresses();
    const chosen = book.find((entry) => entry.id === this.addressId());
    if (chosen === undefined) {
      return this.draft().address();
    }
    return {
      ligne1: chosen.ligne1,
      ligne2: chosen.ligne2,
      codePostal: chosen.codePostal,
      ville: chosen.ville,
    };
  });

  protected readonly zone = computed<DeliveryZoneView | null>(() =>
    resolveZoneForPostalCode(this.zones(), this.address().codePostal.trim()),
  );

  /** « Secteur Nord — livraison 8,00 € » (ou « — livraison offerte »), `null` si la zone est inconnue. */
  protected readonly zoneLabel = computed<string | null>(() => {
    const zone = this.zone();
    if (zone === null) {
      return null;
    }
    const name = zone.label || zone.postalPrefixes[0] || '';
    const fee = this.deliveryOffered()
      ? 'livraison offerte'
      : `livraison ${formatAdjustmentValue(zone.fee)}`;
    return `Secteur ${name} — ${fee}`.trim();
  });

  protected readonly pickupOptions = computed(() =>
    this.pickups().map((point) => ({ value: point.id, label: point.label || point.ville })),
  );

  /** Le carnet, puis « une autre adresse » — l'ordre du panier client. */
  protected readonly addressOptions = computed(() => [
    ...this.addresses().map((entry) => ({
      value: entry.id,
      label: `${entry.label || entry.ville} — ${entry.ligne1}, ${entry.codePostal}`,
    })),
    { value: NEW_ADDRESS, label: 'Une autre adresse…' },
  ]);

  /** L'adresse a ses champs requis (rue, code postal, ville). */
  private readonly addressComplete = computed(() => {
    const address = this.address();
    return (
      address.ligne1.trim() !== '' &&
      address.codePostal.trim() !== '' &&
      address.ville.trim() !== ''
    );
  });

  /**
   * **Les créneaux du point ouvert**, déduits de ses heures d'ouverture.
   *
   * Vide = le point n'a déclaré aucune heure. L'écran le DIT au lieu de
   * proposer n'importe quand — `pickupSlots` refuse déjà d'inventer, et une
   * liste vide sans explication ferait chercher une panne.
   */
  protected readonly slots = computed<readonly PickupSlot[]>(() => {
    const point = this.pickup();
    const slots = point === null ? [] : pickupSlots(point.opening);
    return this.publicSlotsOnly() ? slots.filter((slot) => slot.access === 'public') : slots;
  });

  /** Les créneaux du point, et rien d'autre : il n'y a pas d'option « aucune ». */
  protected readonly slotOptions = computed(() =>
    this.slots().map((slot) => ({
      value: slot.id,
      label: `${slotLabel(slot)}${slot.access === 'pro' ? ' · réservé aux pros' : ''}`,
    })),
  );

  /** Le créneau retenu, ou `''` tant qu'aucun ne l'est. */
  protected readonly slotId = computed<string>(() => {
    const chosen = this.draft().window();
    if (chosen === null) {
      return '';
    }
    const id = idOf(chosen);
    // Une heure reprise qui n'est pas un créneau public du point se rechoisit.
    return this.publicSlotsOnly() && !this.slots().some((slot) => slot.id === id) ? '' : id;
  });

  /** Pourquoi aucun créneau ne se propose à ce point. */
  protected readonly noSlotLine = computed(() =>
    this.publicSlotsOnly()
      ? 'Ce point n’a aucun créneau ouvert aux particuliers — impossible de convenir d’une heure (Réglages › Sites).'
      : 'Ce point n’a aucune heure d’ouverture déclarée — aucun créneau ne peut être convenu, et le client non plus ne peut pas y commander (Réglages › Sites).',
  );

  private chosenWindow(): FulfillmentWindow | null {
    return this.draft().window();
  }

  /**
   * **Le créneau est OBLIGATOIRE**, et il n'y a pas d'échappatoire.
   *
   * 🔴 Une option « aucune heure convenue » a existé une heure, le 2026-09-11,
   * et elle a été retirée : elle rendait l'absence de créneau _acceptable_ alors
   * que c'est précisément ce qu'on cherchait à faire disparaître. Un retard se
   * gère — la file le montre, l'équipe rappelle — ; une commande sans heure ne
   * se gère pas : elle n'a pas de rang dans la file, personne ne sait quand
   * attendre le client, et rien ne peut être en retard.
   *
   * ⚠️ **L'écran n'est pas seul à le tenir** : `adminPlaceOrderPayloadSchema`
   * refuse un retrait sans tranche (`hasWindowWhenPickedUp`). Ce qui se passe
   * ici est un service rendu au commercial — dire la règle avant l'envoi —, pas
   * la règle elle-même.
   *
   * ⚠️ **Un point sans heure déclarée bloque aussi**, et ce n'est pas un
   * durcissement : le parcours CLIENT le bloque déjà. Son dialogue de retrait
   * n'émet que si une tranche est choisie, et `pickupSlots` d'un point sans
   * ouverture ne rend rien — personne ne peut commander sur un tel point
   * (vérifié le 2026-09-11). Laisser passer la saisie staff ferait de l'écran
   * du commercial la seule porte d'entrée de la donnée qu'on vient de bannir.
   * Le message nomme le réglage qui débloque.
   */
  private windowIssue(): string | null {
    if (this.slots().length === 0) {
      return this.publicSlotsOnly()
        ? this.noSlotLine()
        : 'Ce point n’a aucune heure d’ouverture déclarée — impossible de convenir d’un créneau (Réglages › Sites).';
    }
    return this.slotId() === '' ? 'Créneau de retrait à choisir.' : null;
  }

  // ─── La fenêtre d'une LIVRAISON (CA3, CA1b) ────────────────────────────────

  /** L'entrée du carnet livrée, ou `null` pour une adresse dictée. */
  private readonly bookEntry = computed<DeliveryAddressView | null>(
    () => this.addresses().find((entry) => entry.id === this.addressId()) ?? null,
  );

  /** Créneau, échéance ou heure précise : celui de l'adresse, sinon le réglage général. */
  protected readonly windowMode = computed<AddressWindowMode>(() => {
    const ruled = resolveWindowMode(
      this.bookEntry()?.specs.windowMode,
      this.deliveryAvailability().windowMode,
    );
    if (!this.freeTiming()) {
      return ruled;
    }
    const window = this.draft().window();
    return this.chosenTiming() ?? (window === null ? ruled : timingOf(window));
  });

  /** Le mode se choisit ici : l'équipe, sur une adresse hors carnet. */
  protected readonly freeTiming = computed(
    () => this.timingChoice() && this.isCourier() && this.bookEntry() === null,
  );
  /** Le mode cliqué ; `null` : celui de l'heure reprise, sinon le réglage. */
  private readonly chosenTiming = signal<AddressWindowMode | null>(null);
  protected readonly timingOptions = TIMING_OPTIONS;

  /** Un autre mode change ce que l'heure veut dire : elle se retape. */
  protected onTiming(value: string): void {
    if (value !== 'deadline' && value !== 'slot' && value !== 'exact') {
      return;
    }
    this.chosenTiming.set(value);
    this.otherDeadlineOpen.set(false);
    this.slotDraft.set({ start: '', end: '' });
    this.draft().window.set(null);
  }

  /** L'heure fixe tapée, ou `''`. */
  protected readonly typedExact = computed(() => {
    const window = this.draft().window();
    return window !== null && isExactWindow(window) ? window.end : '';
  });

  protected onTypedExact(time: string): void {
    this.chosenTiming.set('exact');
    this.draft().window.set(TIME_HHMM.test(time) ? exactWindowOf(time) : null);
  }

  private readonly deliveryDay = computed(() => {
    const date = this.draft().requestedDate();
    return date === '' ? null : weekdayOfDate(date);
  });

  private readonly readZoneDayWindows = inject(ZONE_DAY_WINDOWS, { optional: true });

  /** Le code postal livré et le jour, quand les deux sont connus en coursier. */
  private readonly zoneDayAsked = computed<ZoneDayAsked | null>(() => {
    if (!this.isCourier()) {
      return null;
    }
    const postalCode = this.address().codePostal.trim();
    const day = this.draft().requestedDate();
    return postalCode === '' || day === '' ? null : { postalCode, day };
  });

  /** La dernière réponse de la zone, avec la demande qu'elle tranche. */
  private readonly zoneDayAnswer = signal<{
    readonly key: string;
    readonly view: DeliveryDayWindowsView;
  } | null>(null);

  /**
   * La grille de la zone livrée ce jour-là quand elle génère ses fenêtres, sinon
   * `null`. Elle **remplace** les fenêtres du carnet : le serveur ne juge plus
   * que la grille, pour tout requérant (plan `fenetres-de-livraison.md`, D2).
   * Sauf à heure précise : l'adresse garde ses heures.
   */
  protected readonly zoneGrid = computed<GeneratedDayWindows | null>(() => {
    // Mode choisi par l'équipe : la grille ne propose plus que ses échéances.
    if (this.windowMode() === 'exact' || (this.freeTiming() && this.windowMode() === 'slot')) {
      return null;
    }
    const asked = this.zoneDayAsked();
    const answer = this.zoneDayAnswer();
    if (asked === null || answer === null || answer.key !== zoneDayKey(asked)) {
      return null;
    }
    return answer.view.source === 'generated' ? answer.view : null;
  });

  /**
   * Les créneaux proposés pour le jour livré : ceux de la zone quand elle les
   * génère, sinon ceux que le CARNET déclare (CA3b, plan composition
   * automatique §14.1) — plusieurs possibles, la commande n'en porte qu'un.
   * Une heure précise s'y choisit comme un créneau sans largeur.
   */
  private readonly bookSlots = computed<readonly FulfillmentWindow[]>(() => {
    return this.aheadOnly(this.listedSlots());
  });

  private readonly listedSlots = computed<readonly FulfillmentWindow[]>(() => {
    const grid = this.zoneGrid();
    if (grid !== null) {
      return grid.slots;
    }
    const specs = this.bookEntry()?.specs;
    if (specs === undefined) {
      return [];
    }
    return this.windowMode() === 'exact'
      ? deadlinesFor(specs.deadlines, this.deliveryDay()).map(exactWindowOf)
      : slotsFor(specs, this.deliveryDay());
  });

  /**
   * En livraison sur stock, seules les fenêtres pas encore finies se proposent :
   * le serveur refuse un créneau passé (`orders.shelf.delivery_slot_past`).
   */
  private aheadOnly(windows: readonly FulfillmentWindow[]): readonly FulfillmentWindow[] {
    if (!this.shelfDelivery()) {
      return windows;
    }
    const now = this.nowClock();
    return windows.filter((window) => window.end > now);
  }

  /**
   * Les créneaux du carnet ce jour-là : la commande en choisit un, même s'il
   * est seul. Le seul créneau était repris en silence par le serveur ; pas de
   * commande sans créneau CHOISI (Hugo, 2026-10-14).
   */
  protected readonly bookSlotOptions = computed(() => {
    const slots = this.bookSlots();
    return slots.length === 0
      ? []
      : slots.map((slot) => ({ value: idOf(slot), label: fulfillmentWindowLabel(slot) }));
  });

  protected readonly slotPlaceholder = computed(() => {
    if (this.windowMode() === 'exact') {
      return 'À quelle heure précise ?';
    }
    return this.zoneGrid() === null ? 'Quel créneau de l’adresse ?' : 'Quel créneau de la zone ?';
  });

  /** Le créneau du carnet retenu, ou `''`. */
  protected readonly bookSlotChoice = computed<string>(() => {
    const window = this.draft().window();
    if (window === null) {
      return '';
    }
    const id = idOf(window);
    return this.bookSlotOptions().some((option) => option.value === id) ? id : '';
  });

  protected onBookSlot(value: string): void {
    const slot = this.bookSlots().find((entry) => idOf(entry) === value);
    if (slot !== undefined) {
      this.draft().window.set({ start: slot.start, end: slot.end });
    }
  }

  /** « Une autre heure » est ouverte — l'heure n'est peut-être pas encore tapée. */
  private readonly otherDeadlineOpen = signal(false);

  /** Les échéances du jour livré : celles de la zone qui les génère, sinon celles de l'adresse. */
  private readonly dayDeadlines = computed(() => {
    const listed =
      this.zoneGrid()?.deadlines ??
      deadlinesFor(this.bookEntry()?.specs.deadlines, this.deliveryDay());
    if (!this.shelfDelivery()) {
      return listed;
    }
    const now = this.nowClock();
    return listed.filter((time) => time > now);
  });

  /** « Une autre heure » s'ajoute-t-elle aux échéances ? Ni en zone générée, ni pour un pro sur stock. */
  private readonly otherDeadlineOffered = computed(
    () => (this.zoneGrid() === null || this.freeTiming()) && this.freeTimeAllowed(),
  );

  /**
   * Les échéances du jour, puis « une autre heure » — sauf en zone générée,
   * où le serveur refuse toute heure hors de la grille.
   */
  protected readonly deadlineOptions = computed(() => {
    const listed = this.dayDeadlines().map((time) => ({
      value: time,
      label: fulfillmentWindowLabel({ start: null, end: time }),
    }));
    return this.otherDeadlineOffered()
      ? [...listed, { value: OTHER_DEADLINE, label: 'Une autre heure…' }]
      : listed;
  });

  /** L'option retenue : une échéance de la liste, « une autre heure », ou `''`. */
  protected readonly deadlineChoice = computed<string>(() => {
    const window = this.draft().window();
    if (this.otherDeadlineOpen() && this.otherDeadlineOffered()) {
      return OTHER_DEADLINE;
    }
    // Rien de présélectionné, pas même la seule échéance du jour (2026-10-14).
    if (window === null || window.start !== null) {
      return '';
    }
    const listed = this.deadlineOptions().some((option) => option.value === window.end);
    if (listed) {
      return window.end;
    }
    return this.otherDeadlineOffered() ? OTHER_DEADLINE : '';
  });

  /** Sans carnet ni échéance à lister, l'heure limite se tape directement. */
  protected readonly deadlineListed = computed(
    () => this.addressBook() || this.dayDeadlines().length > 0,
  );

  protected readonly otherDeadline = computed(
    () => !this.deadlineListed() || this.deadlineChoice() === OTHER_DEADLINE,
  );

  /** L'heure tapée pour « une autre heure », ou `''`. */
  protected readonly typedDeadline = computed(() => {
    const window = this.draft().window();
    return window !== null && window.start === null ? window.end : '';
  });

  protected onDeadline(value: string): void {
    if (value === OTHER_DEADLINE) {
      this.otherDeadlineOpen.set(true);
      this.draft().window.set(null);
      return;
    }
    this.otherDeadlineOpen.set(false);
    this.draft().window.set({ start: null, end: value });
  }

  protected onTypedDeadline(time: string): void {
    this.draft().window.set(TIME_HHMM.test(time) ? { start: null, end: time } : null);
  }

  /** Les bornes tapées, complètes ou non — la fenêtre n'en retient que les complètes. */
  private readonly slotDraft = signal({ start: '', end: '' });

  /**
   * Le créneau tapé en mode créneau, quand le carnet n'en déclare aucun : la
   * saisie en cours, sinon la fenêtre d'un brouillon repris.
   */
  protected readonly typedSlot = computed(() => {
    const typed = this.slotDraft();
    if (typed.start !== '' || typed.end !== '') {
      return typed;
    }
    const window = this.draft().window();
    return { start: window?.start ?? '', end: window?.end ?? '' };
  });

  protected onTypedSlot(bound: 'start' | 'end', time: string): void {
    const next = { ...this.typedSlot(), [bound]: time };
    this.slotDraft.set(next);
    const complete =
      TIME_HHMM.test(next.start) && TIME_HHMM.test(next.end) && next.start < next.end;
    this.draft().window.set(complete ? { start: next.start, end: next.end } : null);
  }

  /**
   * La fenêtre d'une livraison et ce qui l'empêche — `null` = rien à redire.
   * En livraison sur stock, une heure tapée déjà passée est refusée ici,
   * comme le serveur la refuserait.
   */
  private courierWindow(): { window: FulfillmentWindow | null; issue: string | null } {
    const timing = this.scheduledCourierWindow();
    if (!this.shelfDelivery() || timing.window === null) {
      return timing;
    }
    return timing.window.end > this.nowClock()
      ? timing
      : {
          window: null,
          issue: `Cette heure de livraison est déjà passée (${timing.window.end}) : choisissez une heure à venir.`,
        };
  }

  private scheduledCourierWindow(): { window: FulfillmentWindow | null; issue: string | null } {
    const window = this.draft().window();
    const grid = this.zoneGrid();
    if (grid !== null && !this.freeTiming()) {
      return this.zoneGridWindow(window, grid);
    }
    const listed =
      this.windowMode() === 'deadline' ? this.dayDeadlines().length : this.bookSlots().length;
    if (!this.freeTimeAllowed() && listed === 0) {
      return {
        window: null,
        issue:
          'Plus aucune heure à venir inscrite sur cette adresse aujourd’hui : un client pro n’est livré qu’aux heures de sa fiche.',
      };
    }
    if (this.windowMode() === 'deadline') {
      if (window !== null && window.start === null) {
        return { window, issue: null };
      }
      return {
        window: null,
        issue: this.deadlineListed()
          ? 'Échéance de livraison à choisir — une de l’adresse, ou une autre heure. Une livraison ne part plus sans heure.'
          : 'Heure limite de livraison à saisir.',
      };
    }
    if (this.windowMode() === 'exact') {
      if (this.freeTiming()) {
        return this.typedExact() === ''
          ? { window: null, issue: 'Heure fixe de livraison à saisir.' }
          : { window, issue: null };
      }
      return this.exactWindow(window);
    }
    // Même le seul créneau du carnet se choisit : le serveur ne le reprend
    // plus en silence (Hugo, 2026-10-14 : « pas de commande sans créneau »).
    if (this.bookSlots().length > 0) {
      return this.bookSlotChoice() !== ''
        ? { window, issue: null }
        : {
            window: null,
            issue:
              'Créneau de livraison à choisir parmi ceux de l’adresse. Une livraison ne part plus sans heure.',
          };
    }
    return window !== null && window.start !== null
      ? { window, issue: null }
      : {
          window: null,
          issue: this.addressBook()
            ? 'Créneau de livraison à convenir — l’adresse n’en déclare aucun pour ce jour. Une livraison ne part plus sans heure.'
            : 'Créneau de livraison à saisir : de quelle heure à quelle heure.',
        };
  }

  /** À heure précise, l'une des heures de l'adresse ce jour-là, rien d'autre. */
  private exactWindow(window: FulfillmentWindow | null): {
    window: FulfillmentWindow | null;
    issue: string | null;
  } {
    if (this.bookSlotChoice() !== '') {
      return { window, issue: null };
    }
    return {
      window: null,
      issue:
        this.bookSlots().length > 0
          ? 'Heure de livraison à choisir parmi celles de l’adresse, livrée à heure précise.'
          : 'Cette adresse est livrée à heure précise, et n’a aucune heure ce jour-là — choisissez un autre jour, ou ajoutez l’heure sur la fiche du client.',
    };
  }

  /**
   * En zone générée, la fenêtre est l'une de la grille du jour, rien d'autre :
   * un créneau repris d'un brouillon ou du carnet est refusé à la passation.
   */
  private zoneGridWindow(
    window: FulfillmentWindow | null,
    grid: GeneratedDayWindows,
  ): { window: FulfillmentWindow | null; issue: string | null } {
    const deadline = this.windowMode() === 'deadline';
    const offered = deadline ? grid.deadlines.length > 0 : grid.slots.length > 0;
    if (!offered) {
      return {
        window: null,
        issue: deadline
          ? 'La zone ne propose aucune échéance de livraison ce jour-là — choisissez un autre jour.'
          : 'La zone ne propose aucun créneau de livraison ce jour-là — choisissez un autre jour.',
      };
    }
    const chosen = deadline ? this.deadlineChoice() : this.bookSlotChoice();
    if (chosen !== '' && chosen !== OTHER_DEADLINE) {
      return { window, issue: null };
    }
    return {
      window: null,
      issue: deadline
        ? 'Échéance de livraison à choisir parmi celles de la zone. Une livraison ne part plus sans heure.'
        : 'Créneau de livraison à choisir parmi ceux de la zone. Une livraison ne part plus sans heure.',
    };
  }

  protected onShelfTiming(value: string): void {
    this.shelfTiming.set(value === 'from' ? 'from' : 'slot');
    this.draft().window.set(null);
    if (value === 'from') {
      this.onFromTime(this.fromTime() === '' ? nextQuarterOf(new Date()) : this.fromTime());
    }
  }

  protected onShelfSlot(value: string): void {
    const slot = this.slots().find((entry) => entry.id === value);
    if (slot !== undefined) {
      this.draft().window.set({ start: slot.start, end: slot.end });
    }
  }

  /** « À partir de » : de l'heure tapée à la fermeture du point qui la contient. */
  protected onFromTime(time: string): void {
    this.fromTime.set(time);
    const point = this.pickup();
    this.draft().window.set(
      point !== null && TIME_HHMM.test(time) ? fromTimeWindowOf(point.opening, time) : null,
    );
  }

  protected onSlot(value: string): void {
    const slot = this.slots().find((entry) => entry.id === value);
    if (slot === undefined) {
      return;
    }
    this.draft().window.set({ start: slot.start, end: slot.end });
    this.draft().windowProposed.set(false);
  }

  /** Le libellé sous le créneau tant qu'il n'est qu'une proposition. */
  protected readonly slotHint = computed(() =>
    this.draft().windowProposed()
      ? 'Proposé : le premier créneau du point. À confirmer avec le client.'
      : undefined,
  );

  protected readonly choice = computed<FulfillmentChoice>(() =>
    this.isCourier() ? this.courierChoice() : this.pickupChoice(),
  );

  constructor() {
    // Le choix vaut dès l'ouverture (retrait au point par défaut) : l'émettre sur
    // les seules interactions aurait laissé le panier sans acheminement tant que
    // le commercial ne touche à rien, c'est-à-dire dans le cas le plus courant.
    // Il se redit aussi quand la saisie est remplacée : elle a oublié le sien.
    effect(() => {
      this.draft().replaced();
      this.choiceChange.emit(this.choice());
    });
    // Une saisie remplacée d'un bloc emporte les frappes gardées ici : l'heure
    // montrée est toujours celle qui part.
    effect(() => {
      this.draft().replaced();
      untracked(() => {
        this.forgetTyping();
      });
    });
    // Les fenêtres de la zone livrée ce jour-là, relues quand l'adresse ou le
    // jour change. Une lecture en échec se lit comme « du commercial » : la
    // passation juge de toute façon, et son refus nomme les fenêtres admises.
    effect(() => {
      const asked = this.zoneDayAsked();
      const read = this.readZoneDayWindows;
      if (asked === null || read === null) {
        return;
      }
      const key = zoneDayKey(asked);
      read(asked.postalCode, asked.day).then(
        (view) => this.zoneDayAnswer.set({ key, view }),
        () => this.zoneDayAnswer.set({ key, view: { zoneId: null, source: 'commercial' } }),
      );
    });
    // Le premier créneau du point, pré-rempli (Hugo, 2026-11-21) : le prix ne
    // s'estime que sur une commande complète, et attendre un créneau qui n'en
    // change pas le montant laissait le panier sans prix. Le créneau reste
    // obligatoire et visible : c'est une proposition, pas une absence acceptée.
    effect(() => {
      if (
        !this.proposesSlot() ||
        this.isCourier() ||
        this.immediate() ||
        this.shelfEntry() ||
        this.draft().window() !== null
      ) {
        return;
      }
      const first = this.slots().find((slot) => slot.access !== 'pro' || this.audience() === 'b2b');
      if (first !== undefined) {
        this.draft().window.set({ start: first.start, end: first.end });
        this.draft().windowProposed.set(true);
      }
    });
  }

  private pickupChoice(): FulfillmentChoice {
    if (this.immediate()) {
      return this.immediateChoice();
    }
    if (this.shelfEntry()) {
      return this.shelfChoice();
    }
    const point = this.pickup();
    return {
      method: 'pickup',
      pickupAddressId: point?.id ?? null,
      deliveryAddress: null,
      saveToBook: false,
      window: this.chosenWindow(),
      issue: point === null ? this.noPickupIssue() : this.windowIssue(),
    };
  }

  /** Le retrait immédiat : le point du comptoir, ou rien — jamais un autre point. */
  private immediateChoice(): FulfillmentChoice {
    const point = this.counterPoint();
    return {
      method: 'pickup',
      pickupAddressId: point?.id ?? null,
      deliveryAddress: null,
      saveToBook: false,
      window: this.chosenWindow(),
      issue:
        point === null
          ? 'Le point du comptoir n’est pas ouvert aux commandes de ce client (Réglages › Sites).'
          : this.windowIssue(),
    };
  }

  /**
   * Le retrait sur stock : le point choisi, et une heure à venir — rien n'est
   * proposé d'office, c'est l'heure que le client a dite au téléphone.
   */
  private shelfChoice(): FulfillmentChoice {
    const point = this.pickup();
    return {
      method: 'pickup',
      pickupAddressId: point?.id ?? null,
      deliveryAddress: null,
      saveToBook: false,
      window: this.chosenWindow(),
      issue: point === null ? this.noPickupIssue() : this.shelfWindowIssue(),
    };
  }

  /** Pourquoi l'heure d'un retrait sur stock ne va pas — `null` quand elle va. */
  private shelfWindowIssue(): string | null {
    if (this.slots().length === 0) {
      return 'Ce point n’a aucune heure d’ouverture déclarée — impossible de convenir d’une heure (Réglages › Sites).';
    }
    if (this.draft().window() !== null) {
      return null;
    }
    if (this.shelfTiming() === 'from' && TIME_HHMM.test(this.fromTime())) {
      return `Le point est fermé à ${this.fromTime()} : choisissez une heure d’ouverture.`;
    }
    return this.shelfSlotOptions().length === 0 && this.shelfTiming() === 'slot'
      ? 'Plus aucun créneau à venir à ce point aujourd’hui : posez une heure « à partir de », ou choisissez un autre point.'
      : 'Heure de retrait à choisir — un créneau à venir, ou « à partir de ».';
  }

  /**
   * Pourquoi aucun point : plusieurs s'offrent et aucun n'est choisi, ou aucun
   * n'est ouvert à cette clientèle (la liste est déjà la sienne).
   */
  private noPickupIssue(): string {
    if (this.pickups().length > 1) {
      return 'Choisissez le point de retrait : plusieurs sont ouverts à ce client.';
    }
    const who = this.audience() === 'b2b' ? 'aux professionnels' : 'aux particuliers';
    return `Aucun point de retrait n’est ouvert ${who} : proposez la livraison, ou ouvrez le retrait d’un site à cette clientèle (Réglages › Sites).`;
  }

  private courierChoice(): FulfillmentChoice {
    // Un brouillon repris peut rouvrir en coursier alors que la livraison a été
    // fermée depuis : l'option est grisée, et le choix refuse en disant pourquoi.
    const closed = this.deliveryClosedReason();
    if (closed !== null) {
      return {
        method: 'delivery',
        pickupAddressId: null,
        deliveryAddress: null,
        saveToBook: false,
        window: null,
        issue: closed,
      };
    }
    const address = this.address();
    const book = this.bookEntry();
    const timing = this.courierWindow();
    if (!this.addressComplete()) {
      return {
        method: 'delivery',
        pickupAddressId: null,
        deliveryAddress: null,
        saveToBook: false,
        window: null,
        issue: 'Adresse de livraison incomplète — rue, code postal et ville sont requis.',
      };
    }
    return {
      method: 'delivery',
      pickupAddressId: null,
      deliveryAddress: {
        // Une adresse de commande ne porte pas de nom d'usage : le carnet le tient
        // pour ses propres entrées, la saisie n'en a pas.
        label: '',
        ligne1: address.ligne1.trim(),
        ligne2: address.ligne2.trim(),
        codePostal: address.codePostal.trim(),
        ville: address.ville.trim(),
        pays: 'France',
      },
      // Décochée par défaut, et sans effet sur une entrée du carnet : c'est un
      // geste explicite, pas une conséquence d'avoir tapé une adresse.
      saveToBook: this.canKeepAddress() && this.isNewAddress() && this.keepAddress(),
      ...(book === null ? {} : { bookAddressId: book.id }),
      // La fenêtre CHOISIE part toujours — une échéance ou un créneau du
      // carnet, ou celle convenue au téléphone (2026-10-14 : le serveur ne
      // reprend plus le carnet en silence).
      window: timing.window,
      issue:
        this.zone() === null && !this.zonesUnread()
          ? `Aucune tournée ne dessert le ${address.codePostal.trim()} — choisissez le retrait.`
          : timing.issue,
    };
  }

  /**
   * Changer d'acheminement **efface la fenêtre** : une tranche de retrait n'est
   * pas une heure de livraison, et l'inverse.
   */
  protected onMethod(value: string): void {
    if (value === SHELF_ENTRY) {
      this.onShelfEntry();
      return;
    }
    const method = value === 'delivery' ? 'delivery' : 'pickup';
    if (this.draft().entry() !== 'scheduled') {
      // Quitter une prise sur la vitrine rend une commande programmée :
      // demain, comme à l'ouverture, et le créneau se rechoisit. Le point du
      // comptoir n'est pas un choix ; celui du retrait sur stock en est un.
      if (this.draft().entry() === 'immediate') {
        this.draft().pickupId.set('');
      }
      this.draft().entry.set('scheduled');
      this.draft().requestedDate.set(tomorrowIso());
      this.draft().dateProposed.set(true);
      this.resetWindow();
    } else if (method !== this.method()) {
      this.resetWindow();
    }
    this.draft().method.set(method);
  }

  /**
   * Entrer dans la « Commande sur stock » : retrait d'abord, aujourd'hui, le
   * point gardé, et l'heure à poser — un créneau d'une commande programmée ne
   * vaut pas pour une vitrine.
   */
  private onShelfEntry(): void {
    this.resetWindow();
    this.shelfTiming.set('slot');
    this.fromTime.set('');
    this.draft().entry.set('shelf');
    this.draft().method.set('pickup');
    this.draft().requestedDate.set(isoDayOf(new Date()));
    this.draft().dateProposed.set(false);
    this.draft().windowProposed.set(false);
  }

  /**
   * Retrait ou livraison, dans la commande sur stock : la fenêtre de l'un ne
   * vaut pas pour l'autre, le jour reste aujourd'hui.
   */
  protected onShelfMode(value: string): void {
    const method = value === 'delivery' ? 'delivery' : 'pickup';
    if (method === this.method()) {
      return;
    }
    this.resetWindow();
    this.shelfTiming.set('slot');
    this.fromTime.set('');
    this.draft().method.set(method);
  }

  /** Les frappes que le composant garde, oubliées. */
  private forgetTyping(): void {
    this.otherDeadlineOpen.set(false);
    this.slotDraft.set({ start: '', end: '' });
    this.chosenTiming.set(null);
    this.shelfTiming.set('slot');
    this.fromTime.set('');
  }

  private resetWindow(): void {
    this.draft().window.set(null);
    this.otherDeadlineOpen.set(false);
    this.slotDraft.set({ start: '', end: '' });
  }

  /**
   * Changer de point **efface la tranche**, et rouvre la question.
   *
   * 🔴 Les créneaux d'un point ne valent pas pour un autre : le Labo ouvre aux
   * pros à 5 h, le Village à 7 h. Garder l'heure en changeant de comptoir
   * promettrait une porte close — et le serveur refuserait à la passation, une
   * fois le client raccroché.
   */
  protected onPickup(id: string): void {
    this.draft().pickupId.set(id);
    this.draft().window.set(null);
    // « À partir de » se rejuge sur les heures du nouveau point.
    if (this.shelfEntry() && this.shelfTiming() === 'from') {
      this.onFromTime(this.fromTime());
    }
  }

  /** Changer d'adresse efface la fenêtre : les échéances d'un lieu ne valent pas pour un autre. */
  protected onAddress(id: string): void {
    if (id !== this.addressId()) {
      this.resetWindow();
    }
    this.draft().addressId.set(id);
  }

  protected onKeep(event: Event): void {
    const element = event.target;
    if (element instanceof HTMLInputElement) {
      this.draft().keepAddress.set(element.checked);
    }
  }

  /** Répercute un champ de la **saisie** (les champs ne s'ouvrent que sur elle). */
  protected onField(field: keyof DraftAddress, event: Event): void {
    const element = event.target;
    if (element instanceof HTMLInputElement) {
      this.draft().patchAddress({ [field]: element.value });
    }
  }
}

/** `07:00-08:00`, ou `-08:00` sans borne basse — la clé d'un `PickupSlot`. */
function idOf(window: FulfillmentWindow): string {
  return `${window.start ?? ''}-${window.end}`;
}

/** « 7 h 00 – 8 h 00 », ou « avant 8 h 00 » quand le point n'a pas déclaré son ouverture. */
function slotLabel(slot: PickupSlot): string {
  return fulfillmentWindowLabel(slot);
}
