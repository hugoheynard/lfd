import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { instantToLocal } from '@lfd/contracts';
import type { DeliveryAddressView, FulfillmentWindow } from '@lfd/contracts';
// Sans zod, par le sous-chemin : ce dialogue s'ouvre depuis l'accueil (budget `cloudflare`).
import { resolveWindowMode } from '@lfd/contracts/shop-values';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldPanelHeaderComponent,
  FoldTimeComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';

import { payerIsInHouse } from '../../../account/settles-on-account';
import { addressAt, ClientAddresses } from '../../client-addresses.service';
import { ClientCompany } from '../../client-company.service';
import { fill } from '../../copy/client-copy.service';
import { deliveryAddressCopy } from '../../copy/screens/delivery-address.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { ClientLocale } from '../../client-locale.service';
import { serviceDayLabel } from '../../format-day';
import { CHANGE_DAY } from '../slot-picker-dialog/slot-picker-dialog';
import { formatWindow } from '../../format-hour';
import type { ServiceChoice } from '../../order-context.store';
import { dialogSide } from '../../panel-side';
import { ORDER_DIALOG } from '../order-dialog';
import { deliveryWindowOf, slotKey, weekdayOfIsoDate } from '../delivery-window';
import {
  bookLineWindow,
  followZoneDayWindows,
  generatedGrid,
  gridFor,
  proposedDeadlines,
  proposedSlots,
} from '../zone-day-windows';
import { ServicePoints, zoneFeeLabel } from '../pickup-points.store';
import { RovingRadioGroup } from '../../a11y/roving-radio-group';

/** Ce qu'il faut pour ouvrir la porte : l'adresse déjà retenue, s'il y en a une. */
export interface DeliveryAddressData {
  readonly currentId: string | null;

  /**
   * **La saisie libre est-elle permise ?** (Hugo, 2026-09-21)
   *
   * 🔴 C'est l'APPELANT qui tranche, parce que c'est lui qui sait à qui il
   * parle : un visiteur n'a pas de carnet et doit pouvoir taper son adresse ;
   * un pro en a un, et une adresse tapée hors carnet créerait une livraison que
   * personne ne retrouverait au bon de livraison suivant. Le dialogue ne
   * devinerait pas — un carnet vide peut être celui d'un pro dont `GET /me`
   * n'a pas encore répondu.
   */
  readonly allowFreeEntry?: boolean;

  /**
   * 🔴 LE JOUR, OBLIGATOIRE (Hugo, 2026-10-27 : « je ne veux aucune
   * incohérence »). Il se choisit au panneau du jour, et nulle part ailleurs :
   * ce dialogue ne propose plus sa liste de journées. Elle glissait en silence
   * vers une autre journée quand celle du panneau n'avait pas d'heure inscrite
   * à cette adresse ; le refus « aucune heure inscrite » le dit désormais, avec
   * « Je change de date ».
   */
  readonly day: string;
}

/** Une adresse du carnet, telle que la rangée l'affiche. */
interface Entry {
  readonly address: DeliveryAddressView;
  readonly name: string;
  readonly place: string;
  /** Le tarif de la zone, dans sa forme — ou `''` hors zone. */
  readonly fee: string;
  /** `true` quand le code postal ne tombe dans aucune zone servie. */
  readonly outOfZone: boolean;
  /** La fenêtre que le CARNET déclare, ou `''` — et `''` en zone générée, qui la remplace. */
  readonly window: string;
  readonly isDefault: boolean;
  readonly selected: boolean;
}

/**
 * **« On livre où ? »** — la porte du coursier de l'accueil pro.
 *
 * Symétrique du sélecteur de maison : même châssis, même largeur, même geste —
 * la rangée sélectionne, le pied confirme. Les deux portes de l'accueil mènent
 * donc au même enchaînement.
 *
 * ## L'heure se choisit ici, dans une liste fermée
 *
 * Une adresse du carnet ne propose QUE ses échéances ou créneaux inscrits pour
 * le jour du panneau (Hugo, 2026-10-12 : « seules les échéances inscrites sont
 * valides ») ; en zone générée, la grille de la zone les remplace (plan
 * `plan-fenetres-par-zone.md`, D2). Seule la saisie libre hors zone générée
 * tape son heure.
 *
 * Le choix porte l'`id` de l'adresse du carnet (`deliveryAddressId`) : le
 * serveur en lit le contact et la signature.
 *
 * 🔴 **La saisie libre est réservée au visiteur sans carnet**, et c'est
 * l'appelant qui l'ouvre ({@link DeliveryAddressData.allowFreeEntry}). Le
 * carnet d'un pro appartient à sa société et se tient dans « Mon compte » : un
 * champ libre y créerait une adresse que personne ne retrouverait au bon de
 * livraison suivant. Un carnet vide sans saisie libre montre l'état vide, qui
 * dit où les adresses se règlent.
 */
@Component({
  selector: 'app-delivery-address-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    RovingRadioGroup,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldTimeComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './delivery-address-dialog.html',
  styleUrl: './delivery-address-dialog.scss',
})
export class DeliveryAddressDialog {
  static readonly foldPanel: FoldPanelDefaults = ORDER_DIALOG;

  /**
   * Ouvre la porte. Rend le mode de service complet, ou `undefined` si l'on
   * ferme sans choisir — fermer n'est pas choisir.
   */
  static open(
    panels: FoldPanelHostService,
    data: DeliveryAddressData,
  ): FoldPanelRef<ServiceChoice | typeof CHANGE_DAY | undefined> {
    return panels.open<DeliveryAddressData, ServiceChoice | typeof CHANGE_DAY | undefined>(
      DeliveryAddressDialog,
      {
        side: dialogSide(),
        stack: true,
        data,
      },
    );
  }

  readonly data = input.required<DeliveryAddressData>();

  private readonly points = inject(ServicePoints);
  private readonly ref = inject(FoldPanelRef);
  private readonly locale = inject(ClientLocale);

  /**
   * 🔴 Le carnet vient de NOTRE BASE. Une adresse d'exemple posée à côté d'une
   * commande réelle est une livraison à la mauvaise porte — et un carton déposé
   * chez quelqu'un d'autre ne se corrige pas au téléphone.
   */
  private readonly book = inject(ClientAddresses).deliveries;
  /**
   * Un de nos restaurants ne paie pas sa livraison : sa commande est interne,
   * sans montant. Ses lignes et son action ne citent donc aucun frais.
   */
  private readonly firm = inject(ClientCompany);
  private readonly inHouse = computed(() => payerIsInHouse(this.firm.company()));

  protected readonly c = screenCopy('deliveryAddress', deliveryAddressCopy);

  protected readonly picked = signal<string | null>(null);

  /** Les quatre champs de la saisie libre. Ils ne servent QUE cette commande. */
  protected readonly ligne1 = signal('');
  protected readonly ligne2 = signal('');
  protected readonly codePostal = signal('');
  protected readonly ville = signal('');

  /** Vrai quand l'écran montre le formulaire plutôt que le carnet. */
  protected readonly freeEntry = computed(
    () => this.data().allowFreeEntry === true && this.book().length === 0,
  );

  /** La zone du code postal tapé, `null` tant qu'il n'en touche aucune. */
  private readonly typedZone = computed(() => {
    const code = this.codePostal().trim();
    return code === '' ? null : this.points.zoneFor(code);
  });

  /** Le tarif de la zone tapée, pour l'action. */
  protected readonly typedFee = computed(() => {
    const zone = this.typedZone();
    return zone === null ? '' : zoneFeeLabel(zone.fee);
  });

  /**
   * Le refus de la saisie libre : un code postal tapé ENTIER qu'aucune zone ne
   * dessert.
   *
   * ⚠️ On attend qu'il soit complet — cinq chiffres — au lieu de refuser dès la
   * première frappe : un « 7 » n'est pas hors zone, il est inachevé, et le dire
   * ferait lire un refus à chaque caractère.
   */
  protected readonly typedOutOfZone = computed(
    () => this.codePostal().trim().length >= POSTAL_CODE_LENGTH && this.typedZone() === null,
  );

  private readonly freeReady = computed(
    () => this.ligne1().trim() !== '' && this.ville().trim() !== '' && this.typedZone() !== null,
  );

  constructor() {
    // Idempotent : la boutique a souvent déjà lu les zones.
    void this.points.hydrate();
    // L'adresse par défaut se coche quand le carnet ARRIVE, pas avant : le
    // dialogue peut s'ouvrir plus vite que `GET /me` ne répond.
    effect(() => {
      const book = this.book();
      if (this.picked() === null && this.data().currentId === null && book.length > 0) {
        this.picked.set(book.find((address) => address.isDefault)?.id ?? null);
      }
    });
  }

  /**
   * Le code postal tapé, en saisie libre, dès qu'il est complet et servi —
   * `null` sinon.
   */
  private readonly typedCode = computed(() => {
    const code = this.codePostal().trim();
    return this.freeEntry() && this.typedZone() !== null && code.length >= POSTAL_CODE_LENGTH
      ? code
      : null;
  });

  /**
   * Les heures de la zone ce jour-là, pour chaque code postal du carnet — ou
   * pour le code tapé : elles servent le choix de l'heure ET la rangée, qui
   * tait la fenêtre du commercial en zone générée (D2).
   */
  private readonly zones = followZoneDayWindows(
    () => {
      const typed = this.typedCode();
      return this.freeEntry()
        ? typed === null
          ? []
          : [typed]
        : this.book().map((address) => address.codePostal);
    },
    () => this.date(),
  );

  protected readonly entries = computed<readonly Entry[]>(() => {
    const copy = this.c();
    const selectedId = this.picked() ?? this.data().currentId;
    const day = this.date();
    const inHouse = this.inHouse();
    return this.book().map((address) => {
      const zone = this.points.zoneFor(address.codePostal);
      const replaced = generatedGrid(this.zones.answer(address.codePostal, day)) !== null;
      return {
        address,
        name: address.label || address.ligne1,
        place: `${address.ligne1} · ${address.codePostal}`,
        fee: zone === null || inHouse ? '' : fill(copy.fee, { fee: zoneFeeLabel(zone.fee) }),
        outOfZone: zone === null,
        window: bookLineWindow(address, replaced, copy.window, copy.when.before),
        isDefault: address.isDefault,
        selected: address.id === selectedId,
      };
    });
  });

  /** L'adresse retenue — et elle doit être DANS une zone servie pour compter. */
  protected readonly chosen = computed(() => {
    const entry = this.entries().find((candidate) => candidate.selected) ?? null;
    return entry === null || entry.outOfZone ? null : entry;
  });

  // ─── L'heure de la livraison (CA3, CA1b — 2026-10-03) ─────────────────────

  /** L'échéance retenue dans la liste inscrite, ou `''`. */
  protected readonly deadlinePick = signal('');
  /** L'heure tapée — saisie libre seulement : un visiteur n'a pas d'échéance inscrite. */
  protected readonly typedDeadline = signal('');
  /** Le créneau du carnet retenu (sa clé), quand le jour en porte plusieurs. */
  protected readonly slotPick = signal('');
  protected readonly slotStart = signal('');
  protected readonly slotEnd = signal('');

  /** L'adresse du carnet retenue — `null` pour une saisie libre. */
  private readonly bookAddress = computed(() =>
    this.freeEntry() ? null : (this.chosen()?.address ?? null),
  );

  // ─── Les heures de la zone (plan `plan-fenetres-par-zone.md`, lot Z3) ───────

  /**
   * Le code postal livré et le jour : celui de l'adresse retenue, ou celui
   * tapé dès qu'il est complet et qu'une zone le sert.
   */
  private readonly zoneCode = computed(() =>
    this.freeEntry() ? this.typedCode() : (this.chosen()?.address.codePostal.trim() ?? null),
  );

  /** La réponse de la zone livrée — `null` tant qu'elle n'est pas arrivée. */
  private readonly zoneView = computed(() => {
    const code = this.zoneCode();
    return code === null ? null : this.zones.answer(code, this.date());
  });

  /**
   * La grille de la zone ce jour-là, quand elle génère ses heures : elle
   * REMPLACE celles de l'adresse et ferme la saisie libre — la passation
   * refuse toute autre heure, pour le pro comme pour le particulier (D2).
   */
  protected readonly zoneGrid = computed(() => gridFor(this.zoneView(), this.bookAddress()));

  /** On sait ce que la zone impose — ou il n'y a pas encore de lieu à demander. */
  private readonly zoneKnown = computed(() => this.zoneCode() === null || this.zoneView() !== null);

  /** L'heure se TAPE : saisie libre hors zone générée seulement. */
  protected readonly typesWindow = computed(() => this.freeEntry() && this.zoneGrid() === null);

  /** Créneau, échéance ou heure précise : celui de l'adresse, sinon le réglage général. */
  protected readonly windowMode = computed(() =>
    resolveWindowMode(
      this.bookAddress()?.specs.windowMode,
      this.points.deliveryAvailability().windowMode ?? 'deadline',
    ),
  );

  // ─── Le jour de la livraison (Hugo, 2026-10-13 : « je ne peux pas choisir le jour ») ───

  /** La journée livrée : celle du panneau du jour. */
  protected readonly date = computed(() => this.data().day);

  /** « Demain », « Aujourd'hui », ou la date — le jour comme un fait. */
  protected readonly dateLabel = computed(() => {
    const copy = this.c().day;
    return serviceDayLabel(this.date(), instantToLocal(new Date()).day, this.locale.current(), {
      today: copy.today,
      tomorrow: copy.tomorrow,
    });
  });

  /** « Je change de date » : retour au panneau du jour, puis ici. */
  protected changeDay(): void {
    this.ref.close(CHANGE_DAY);
  }

  private readonly day = computed(() => weekdayOfIsoDate(this.date()));

  private readonly dayDeadlines = computed(() =>
    proposedDeadlines(this.zoneGrid(), this.bookAddress(), this.day()),
  );

  /** Les créneaux proposés ce jour (CA3b) — plusieurs possibles. */
  private readonly daySlots = computed(() =>
    proposedSlots(this.zoneGrid(), this.bookAddress(), this.day()),
  );

  /**
   * Faut-il taper un créneau ? Seulement en saisie libre : une adresse du
   * carnet n'admet que ses créneaux inscrits (2026-10-12).
   */
  protected readonly asksSlot = computed(() => this.typesWindow() && this.windowMode() === 'slot');

  /**
   * L'adresse du carnet n'a AUCUNE heure inscrite pour ce jour dans son mode :
   * rien à choisir, rien à taper — elle se règle dans « Mon compte ».
   */
  protected readonly noneRegistered = computed(
    () =>
      !this.typesWindow() &&
      this.zoneKnown() &&
      (this.windowMode() === 'deadline'
        ? this.dayDeadlines().length === 0
        : this.daySlots().length === 0),
  );

  /** Les créneaux du carnet ce jour-là : on en choisit un, même s'il est seul (2026-10-14). */
  protected readonly slotOptions = computed(() => {
    const slots = this.daySlots();
    const before = this.c().when.before;
    return this.windowMode() === 'deadline' || slots.length === 0
      ? []
      : slots.map((slot) => ({
          value: slotKey(slot),
          label: formatWindow(slot.start, slot.end, before),
        }));
  });

  /** L'option montrée : le choix, ou rien — plusieurs créneaux ne se devinent pas. */
  protected readonly slotValue = computed(() => {
    const picked = this.slotPick();
    return this.slotOptions().some((option) => option.value === picked) ? picked : '';
  });

  /** Les SEULES échéances proposées : celles que l'adresse inscrit pour ce jour. */
  protected readonly deadlineOptions = computed(() => {
    const before = this.c().when.before;
    return this.dayDeadlines().map((time) => ({
      value: time,
      label: formatWindow(null, time, before),
    }));
  });

  /**
   * L'option montrée : le choix, ou rien — même une échéance seule se choisit
   * (Hugo, 2026-10-14 : « pas de commande sans créneau »).
   */
  protected readonly deadlineValue = computed(() => {
    const picked = this.deadlinePick();
    return this.dayDeadlines().includes(picked) ? picked : '';
  });

  /** La fenêtre envoyée ; `undefined` tant qu'il manque une heure. */
  private readonly window = computed<FulfillmentWindow | undefined>(() => {
    const typed = this.typesWindow();
    return deliveryWindowOf({
      mode: this.windowMode(),
      daySlots: this.daySlots(),
      // Une heure tapée ne part qu'en saisie libre hors zone générée ; sinon,
      // seule une heure de la liste du moment.
      deadline: typed ? this.typedDeadline() : this.deadlineValue(),
      slot: this.slotPick(),
      slotStart: typed ? this.slotStart() : '',
      slotEnd: typed ? this.slotEnd() : '',
    });
  });

  /** Ce qu'il manque, dit sous l'action — `null` quand l'heure est là. */
  protected readonly windowMissing = computed(() => {
    if (this.window() !== undefined) {
      return null;
    }
    if (this.noneRegistered()) {
      return this.zoneGrid() === null ? this.c().when.noneRegistered : this.c().when.noneInZone;
    }
    if (this.windowMode() === 'deadline') {
      return this.c().when.missingDeadline;
    }
    return this.slotOptions().length > 0
      ? this.c().when.missingBookSlot
      : this.c().when.missingSlot;
  });

  /** L'action est-elle ouverte ? L'adresse, puis l'heure — une livraison ne part plus sans. */
  protected readonly ready = computed(
    () =>
      (this.freeEntry() ? this.freeReady() : this.chosen() !== null) &&
      this.zoneKnown() &&
      this.window() !== undefined,
  );

  protected readonly ctaLabel = computed(() => {
    if (this.freeEntry()) {
      const fee = this.typedFee();
      return this.freeReady() ? fill(this.c().cta, { fee }) : this.c().ctaIdle;
    }
    const entry = this.chosen();
    if (entry === null) {
      return this.c().ctaIdle;
    }
    const zone = this.points.zoneFor(entry.address.codePostal);
    return zone === null ? this.c().ctaIdle : fill(this.c().cta, { fee: zoneFeeLabel(zone.fee) });
  });

  /** Une adresse hors zone se touche, mais ne se retient pas : le refus précède l'effort. */
  protected pick(entry: Entry): void {
    if (entry.address.id !== this.chosen()?.address.id) {
      // Les échéances d'un lieu ne valent pas pour un autre.
      this.deadlinePick.set('');
      this.slotPick.set('');
    }
    this.picked.set(entry.address.id);
  }

  /** Le libellé de la fenêtre choisie. */
  private windowLabel(window: FulfillmentWindow): string {
    return formatWindow(window.start, window.end, this.c().when.before);
  }

  /**
   * Rend le mode de service COMPLET.
   *
   * 🔴 La fenêtre (CA3, CA1b — 2026-10-03) : celle que le client vient de
   * CHOISIR — une échéance ou un créneau du carnet, ou le créneau tapé. Plus
   * jamais `null` pour « le serveur la reprend » (Hugo, 2026-10-14 : « pas de
   * commande sans créneau »).
   *
   * 🔴 Le CODE POSTAL, jamais le tarif : la zone s'en déduit côté serveur, qui
   * applique alors le même barème que la facture.
   */
  protected confirm(): void {
    const date = this.date();
    if (this.freeEntry()) {
      this.confirmTyped(date);
      return;
    }
    const entry = this.chosen();
    if (entry === null) {
      return;
    }
    const address = entry.address;
    const window = this.window();
    if (window === undefined) {
      return;
    }
    this.ref.close({
      mode: 'delivery',
      window,
      place: entry.name,
      at: addressAt(entry.name),
      address: `${address.ligne1}, ${address.codePostal}`,
      codePostal: address.codePostal,
      slot: this.windowLabel(window),
      date,
      deliveryAddressId: address.id,
      deliveryAddress: {
        label: entry.name,
        ligne1: address.ligne1,
        ligne2: address.ligne2,
        codePostal: address.codePostal,
        ville: address.ville,
        pays: address.pays,
      },
    });
  }

  /**
   * L'adresse TAPÉE, rendue au même format que celle du carnet.
   *
   * 🔴 Ni identifiant ni fenêtre : elle n'existe dans aucun carnet, donc elle
   * ne promet aucune heure. Le serveur en déduit la zone depuis le code postal,
   * et applique le barème de la facture — c'est pourquoi rien ici ne porte de
   * montant.
   *
   * ⚠️ Le libellé est l'ADRESSE elle-même : il n'y a pas de nom d'usage à
   * afficher, et en inventer un (« Mon adresse ») ferait figurer sur la
   * commande un mot que personne n'a tapé.
   */
  private confirmTyped(date: string): void {
    const ligne1 = this.ligne1().trim();
    const ville = this.ville().trim();
    const codePostal = this.codePostal().trim();
    const window = this.window();
    if (window === undefined) {
      return;
    }
    this.ref.close({
      mode: 'delivery',
      window,
      place: ligne1,
      at: addressAt(ligne1),
      address: `${ligne1}, ${codePostal}`,
      codePostal,
      slot: this.windowLabel(window),
      date,
      deliveryAddressId: null,
      deliveryAddress: {
        label: ligne1,
        ligne1,
        ligne2: this.ligne2().trim(),
        codePostal,
        ville,
        pays: PAYS,
      },
    });
  }
}

/**
 * Le pays de la saisie libre.
 *
 * ⚠️ En dur, et c'est assumé : la maison livre en station, et aucun champ
 * d'écran ne demande le pays. Le jour où une zone franchit la frontière, c'est
 * un champ de plus — pas une valeur à deviner ici.
 */
const PAYS = 'France';

/** Un code postal français en compte cinq — ce qui rend « complet » vérifiable. */
const POSTAL_CODE_LENGTH = 5;
