import { effect, inject, Injectable, signal, untracked } from '@angular/core';

import type { BillingAddressPayload, FulfillmentWindow } from '@lfd/contracts';
// Valeur par le sous-chemin sans zod : chargé au démarrage (budget `cloudflare`).
import { deliveryOpenTo } from '@lfd/shop-contracts/shop-values';

import { ClientAudience } from './client-audience.service';
import { ClientWorkspace } from './client-workspace.service';
import { ServicePoints } from './shop/pickup-points.store';
import { clearLocal, isRecord, readLocal, readString, writeLocal } from './local-store';

/**
 * Le mode de service retenu, avec tout ce qu'il entraîne.
 *
 * La remise et les frais VOYAGENT avec le lieu : ce sont des propriétés du
 * point de retrait ou de la zone, pas des constantes d'écran. Le panier n'a
 * ainsi rien à savoir de la station pour afficher son décompte.
 */
interface ServiceChoiceBase {
  /** Le lieu, tel qu'on le nomme : « Le Labo », « Le Chalet ». */
  readonly place: string;
  /**
   * Le même lieu au complément : « au Labo », « au chalet ». La ligne de remise
   * le lit tel quel — une concaténation avec `place` donnerait « Remise Le
   * Labo ».
   */
  readonly at: string;
  readonly address: string;
  readonly slot: string;
  /**
   * La **fenêtre structurée** derrière le libellé — `{ start, end }` en `HH:mm`.
   *
   * 🔴 Seul le LIBELLÉ voyageait (« 7 h – 8 h »), et il ne dit rien à un
   * serveur : la commande partait donc sans tranche demandée, et le bon de
   * commande n'avait aucune heure à imprimer. Le dialogue de retrait avait
   * pourtant un vrai `PickupSlot` sous la main — il l'aplatissait à la frontière
   * du store.
   *
   * `null` = aucune tranche demandée, ce qui reste un cas légitime : un client
   * peut n'en vouloir aucune, et c'est différent d'une heure inventée.
   */
  readonly window: FulfillmentWindow | null;
  /**
   * **La journée de retrait ou de livraison**, `AAAA-MM-JJ`.
   *
   * Elle était implicite — « les créneaux de demain » — et l'implicite ne
   * traverse pas une API : `requestedDeliveryDate` est obligatoire à la
   * passation, parce que c'est la journée de production. Cf. `slotDate`.
   */
  readonly date: string;
}

/**
 * Le mode de service retenu — **une identité, jamais un montant**.
 *
 * 🔴 Ce type portait `discount` (en pourcent) et `fee` (en euros), lus d'une
 * maquette. Trois choses s'y jouaient mal : la remise d'un point de retrait peut
 * être un MONTANT, que ce champ ne savait pas dire ; les frais voyageaient en
 * euros flottants ; et les deux étaient des nombres que le navigateur pouvait
 * contredire au centime près.
 *
 * Ce qu'il porte désormais est ce que le SERVEUR a besoin de savoir pour
 * chiffrer : quel point, ou quel code postal. Les montants reviennent de
 * `POST /shop/quote`, et le front n'a plus de chiffre à se tromper.
 */
export type ServiceChoice =
  | (ServiceChoiceBase & {
      readonly mode: 'pickup';
      /** Le point retenu, ou `null` pour celui par défaut — comme à la caisse. */
      readonly pickupAddressId: string | null;
    })
  | (ServiceChoiceBase & {
      readonly mode: 'delivery';
      /** Le code postal livré. La ZONE s'en déduit côté serveur, jamais ici. */
      readonly codePostal: string;
      /**
       * **L'adresse complète, telle que la commande l'exige.**
       *
       * Le code postal suffit à CHIFFRER — la zone s'en déduit — mais pas à
       * livrer : `POST /orders` refuse une livraison sans adresse, et il a
       * raison. Deux champs pour deux questions, et non un champ qui servirait
       * mal aux deux.
       */
      readonly deliveryAddress: BillingAddressPayload;
      /**
       * L'adresse **du carnet** d'où vient `deliveryAddress`, ou `null` quand
       * elle n'en vient pas (saisie libre, visiteur, choix stocké avant ce
       * champ).
       *
       * Le snapshot postal ne dit pas de quelle ligne du carnet il est la
       * copie : sans l'identité, le serveur ne peut pas en tirer le contact, la
       * signature ni la fenêtre, et la feuille de route dit « adresse non
       * reliée au carnet ». Elle se perdait ici jusqu'au 2026-09-29.
       */
      readonly deliveryAddressId: string | null;
    });

/**
 * La fenêtre relue du stockage local, ou `null`.
 *
 * Validée champ par champ plutôt que castée : ce qui vient de `localStorage` a
 * pu être écrit par une version précédente de l'app, ou à la main. Une forme
 * inattendue vaut « aucune tranche », jamais une heure approximative.
 */
function parseWindow(raw: unknown): FulfillmentWindow | null {
  if (!isRecord(raw)) {
    return null;
  }
  const end = readString(raw['end']);
  if (end === null) {
    return null;
  }
  return { start: readString(raw['start']), end };
}

const KEY = 'order.choice';

/** Le brouillon « retrait à cette maison », quand une maison a été désignée. */
const HOUSE_DRAFT_KEY = 'order.houseDraft';

/**
 * **Le parcours en cours**, avant que le choix soit complet (plan
 * `documentation/commandes/passation/plan-barre-qui-accompagne.md`).
 *
 * Ce qui a déjà été répondu — le jour, le mode, la maison — et rien de plus :
 * un brouillon n'est pas un mode de service, et rien ne le chiffre ni ne le
 * commande. La barre du panier le dit, et son geste reprend à l'étape qui
 * manque. Tous les champs sont facultatifs : partie d'une porte de l'accueil,
 * la commande connaît son mode AVANT son jour.
 *
 * `pickupAddressId` et `address` voyagent avec `place` pour que la reprise
 * rouvre l'heure de CETTE maison, sans redemander laquelle.
 */
export interface OrderDraft {
  readonly date?: string;
  readonly mode?: 'pickup' | 'delivery';
  readonly place?: string;
  readonly pickupAddressId?: string;
  readonly address?: string;
}

/**
 * Le brouillon « retrait à cette maison » relu du navigateur, ou `null`.
 *
 * Seule cette forme se relit : un retrait, une maison nommée par son id. La
 * journée suit si elle est une date ; le reste du parcours ne se persiste pas.
 */
export function parseHouseDraft(raw: unknown): OrderDraft | null {
  if (!isRecord(raw) || raw['mode'] !== 'pickup') {
    return null;
  }
  const pickupAddressId = readString(raw['pickupAddressId']);
  if (pickupAddressId === null) {
    return null;
  }
  const place = readString(raw['place']);
  const address = readString(raw['address']);
  const date = readString(raw['date']);
  return {
    mode: 'pickup',
    pickupAddressId,
    ...(place === null ? {} : { place }),
    ...(address === null ? {} : { address }),
    ...(date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {}),
  };
}

/** Ce qui est relu du navigateur est du texte : on VALIDE avant de le croire. */
export function parseChoice(raw: unknown): ServiceChoice | null {
  if (!isRecord(raw)) {
    return null;
  }
  const mode = readString(raw['mode']);
  const place = readString(raw['place']);
  const at = readString(raw['at']);
  const address = readString(raw['address']);
  const slot = readString(raw['slot']);
  const date = readString(raw['date']);
  if (place === null || at === null || address === null || slot === null || date === null) {
    return null;
  }
  // La fenêtre relue du stockage local : absente sur un choix posé avant
  // qu'elle n'existe, ce qui vaut « aucune tranche demandée ». On ne la
  // reconstitue pas depuis le LIBELLÉ — « 7 h – 8 h » n'est pas une heure.
  const base = { place, at, address, slot, date, window: parseWindow(raw['window']) };
  if (mode === 'pickup') {
    // `undefined` et `null` ne se distinguent pas ici, et n'ont pas à l'être :
    // les deux veulent dire « le point par défaut », ce que le serveur sait
    // résoudre.
    return { ...base, mode, pickupAddressId: readString(raw['pickupAddressId']) };
  }
  if (mode === 'delivery') {
    const codePostal = readString(raw['codePostal']);
    const deliveryAddress = parseAddress(raw['deliveryAddress']);
    if (codePostal === null || deliveryAddress === null) {
      return null;
    }
    // Absent sur un choix stocké avant le 2026-09-29 : vaut « non relié au
    // carnet », jamais un refus — le choix reste bon à livrer.
    const deliveryAddressId = readString(raw['deliveryAddressId']);
    return { ...base, mode, codePostal, deliveryAddress, deliveryAddressId };
  }
  return null;
}

/**
 * L'adresse relue du navigateur — **validée**, parce que c'est elle qui partira
 * au serveur. Un champ manquant ferait refuser la commande au moment du
 * règlement, sur un panier composé.
 */
function parseAddress(raw: unknown): BillingAddressPayload | null {
  if (!isRecord(raw)) {
    return null;
  }
  const ligne1 = readString(raw['ligne1']);
  const codePostal = readString(raw['codePostal']);
  const ville = readString(raw['ville']);
  const pays = readString(raw['pays']);
  if (ligne1 === null || codePostal === null || ville === null || pays === null) {
    return null;
  }
  return {
    label: readString(raw['label']) ?? '',
    ligne1,
    ligne2: readString(raw['ligne2']) ?? '',
    codePostal,
    ville,
    pays,
  };
}

/**
 * **Le contexte de la commande** — ce qui a été décidé à l'écran de commande, et
 * que tous les écrans suivants portent.
 *
 * Un **store** : un état et sa persistance, aucun comportement. Il s'appelait
 * `ClientOrder`, à une lettre de `ClientOrders` qui garde les commandes PASSÉES
 * — deux noms voisins pour deux choses sans rapport, et rien dans le premier ne
 * disait qu'il n'y avait là qu'un état.
 *
 * Le mode n'est jamais une étape passée : la carte du bandeau le rappelle, le
 * panier le récapitule, la confirmation le répète. Il vit donc plus longtemps
 * qu'un écran — et, depuis qu'il est relu du navigateur, plus longtemps qu'un
 * onglet : rafraîchir la boutique ne renvoie plus à la question.
 *
 * 🔴 **Le `null` est un état de plein droit**, pas un trou à combler : « je
 * n'ai pas encore dit où je suis servi » est ce que la boutique laisse faire —
 * on visite d'abord, on choisit ensuite. Il n'est exigé qu'au règlement. C'est
 * pour ça que ses lecteurs l'INJECTENT au lieu de le recevoir : un état absent
 * qui descend en entrée est un état qu'un parent peut oublier de passer, et le
 * défaut se lirait alors comme « aucun service » plutôt que comme un oubli.
 */
@Injectable({ providedIn: 'root' })
export class OrderContextStore {
  private readonly workspace = inject(ClientWorkspace);
  private readonly audience = inject(ClientAudience);
  private readonly points = inject(ServicePoints);

  readonly choice = signal<ServiceChoice | null>(readLocal(KEY, parseChoice));

  /**
   * Le parcours en cours, ou `null`. Posé par `OrderDoors` à chaque étape,
   * effacé quand le choix complet s'écrit ; GARDÉ quand on ferme un dialogue
   * en route — la barre dit alors où l'on s'est arrêté. En mémoire, sauf
   * une exception : le brouillon d'une maison DÉSIGNÉE ({@link pinHouse} —
   * lien direct, carte d'une maison) est relu du navigateur, parce que le
   * lien a quitté l'adresse et qu'un rechargement perdait la maison (Hugo,
   * 2026-10-30).
   */
  readonly draft = signal<OrderDraft | null>(readLocal(HOUSE_DRAFT_KEY, parseHouseDraft));

  /**
   * La maison dont le brouillon se persiste, ou `null`. Elle cesse de l'être
   * dès que le brouillon parle d'autre chose — une autre maison, la livraison,
   * plus rien — ou qu'un choix complet est écrit.
   */
  private pinnedHouse: string | null = untracked(() => this.draft())?.pickupAddressId ?? null;

  /**
   * La date d'ouverture à laquelle la journée retenue vient d'être RAMENÉE,
   * ou `null`. Posée par l'effet du premier jour commandable, effacée quand
   * le client ferme la notice (`FirstDayMovedCallout`) : sans elle, le
   * déplacement se faisait en silence — la régression du 2026-10-13 (« je
   * croyais commander pour demain… »). Elle ne revient que si la date bouge
   * de nouveau : une journée déjà à la date ou après ne la pose pas.
   */
  readonly movedToFirstDay = signal<string | null>(null);

  /** Le dernier espace CONNU — `null` tant que `/me` n'a pas répondu. */
  private seen: string | null = null;

  constructor() {
    // Un choix vide EFFACE la clé plutôt que d'y écrire `null` : l'oubli à la
    // déconnexion remet le choix à vide, et cet effet passe après lui.
    effect(() => {
      const choice = this.choice();
      if (choice === null) {
        clearLocal(KEY);
      } else {
        writeLocal(KEY, choice);
      }
    });

    effect(() => {
      const draft = this.draft();
      const choice = this.choice();
      if (
        this.pinnedHouse !== null &&
        choice === null &&
        draft?.mode === 'pickup' &&
        draft.pickupAddressId === this.pinnedHouse
      ) {
        writeLocal(HOUSE_DRAFT_KEY, draft);
        return;
      }
      this.pinnedHouse = null;
      clearLocal(HOUSE_DRAFT_KEY);
    });

    /**
     * **Une maison désignée devenue non offerte est oubliée** — même règle
     * que le retrait complet ci-dessous, sur le brouillon relu : un lien
     * d'hier vers un site archivé ne doit pas survivre à son point.
     */
    effect(() => {
      const draft = this.draft();
      if (
        draft?.pickupAddressId === undefined ||
        draft.pickupAddressId !== this.pinnedHouse ||
        !this.points.pickupsKnown()
      ) {
        return;
      }
      if (!this.points.pickups().some((point) => point.id === draft.pickupAddressId)) {
        this.draft.set(null);
      }
    });

    /**
     * 🔴 **Un changement d'espace efface le mode de service** (plan D7).
     *
     * Une adresse de livraison appartient à une société, et la remise de
     * retrait d'un point peut changer d'un espace à l'autre : garder le choix
     * ferait livrer une commande perso chez l'employeur, ou annoncer une remise
     * qui ne s'applique plus.
     *
     * La PREMIÈRE résolution n'efface rien : passer de « inconnu » à un espace
     * n'est pas une bascule, c'est la page qui se charge — et le choix relu du
     * navigateur a été fait dans cet espace-là.
     */
    effect(() => {
      const current = this.workspace.current();
      if (current === null) {
        return;
      }
      if (this.seen !== null && this.seen !== current) {
        this.choice.set(null);
        this.draft.set(null);
      }
      this.seen = current;
    });

    /**
     * 🔴 **Une livraison devenue interdite s'efface** (plan remise et livraison
     * par clientèle, D7).
     *
     * Le choix est relu du navigateur : il a pu être posé avant que le
     * back-office ferme la livraison à cette clientèle, ou dans une société
     * qui n'est plus active. Le garder ferait composer un panier que le devis
     * puis la commande refuseront.
     *
     * Rien ne s'efface sur une supposition : ni tant que la clientèle est
     * inconnue (un pro pris pour un particulier le temps de `/me`), ni tant que
     * le réglage n'a pas été LU — son défaut ouvert n'est pas une réponse.
     */
    effect(() => {
      const choice = this.choice();
      if (choice?.mode !== 'delivery') {
        return;
      }
      // Idempotent : les écrans qui montrent les points l'ont souvent déjà fait.
      untracked(() => {
        void this.points.hydrate();
      });
      const audience = this.audience.current();
      if (audience === null || !this.points.deliveryAvailabilityKnown()) {
        return;
      }
      // Le réglage « Livraison » est la SEULE porte depuis le 2026-10-09 : la
      // clé `publicDelivery`, qui doublait `openToB2c` pour les particuliers,
      // est retirée — le serveur n'oppose plus que ce réglage.
      if (!deliveryOpenTo(this.points.deliveryAvailability(), audience)) {
        this.choice.set(null);
      }
    });

    /**
     * **Une journée d'avant le premier jour commandable est ramenée à lui**
     * (plan `plan-premier-jour-commandable.md`, lot J4). Le choix ou le
     * parcours ont pu être posés avant que la date le soit — ou par une
     * personne exemptée, dans un autre espace : la passation le refuserait.
     * Seule la journée bouge ; le lieu et l'heure restent ceux choisis.
     */
    effect(() => {
      const floor = this.points.firstOrderableDay();
      if (floor === null) {
        return;
      }
      const choice = this.choice();
      let moved = false;
      if (choice !== null && choice.date < floor) {
        this.choice.set({ ...choice, date: floor });
        moved = true;
      }
      const draft = this.draft();
      if (draft?.date !== undefined && draft.date < floor) {
        this.draft.set({ ...draft, date: floor });
        moved = true;
      }
      if (moved) {
        this.movedToFirstDay.set(floor);
      }
    });

    /**
     * 🔴 **Un retrait devenu impossible s'efface** (2026-10-16).
     *
     * Plus de site par défaut : le dernier site ouvert à une clientèle peut
     * lui être retiré. Un retrait relu du navigateur sur un point que la liste
     * servie pour CET espace ne porte plus mènerait au refus de la caisse.
     * Rien ne s'efface tant que la liste n'a pas été servie pour qui regarde.
     */
    effect(() => {
      const choice = this.choice();
      if (choice?.mode !== 'pickup' || !this.points.pickupsKnown()) {
        return;
      }
      const offered = this.points.pickups();
      const gone =
        offered.length === 0 ||
        (choice.pickupAddressId !== null &&
          !offered.some((point) => point.id === choice.pickupAddressId));
      if (gone) {
        this.choice.set(null);
      }
    });
  }

  /**
   * Pose le brouillon « retrait à cette maison » et le PERSISTE : il survit
   * à un rechargement tant qu'il parle de cette maison et qu'aucun choix
   * complet ne le remplace.
   */
  pinHouse(draft: OrderDraft & { readonly pickupAddressId: string }): void {
    this.pinnedHouse = draft.pickupAddressId;
    this.draft.set(draft);
  }

  /**
   * Vide le choix et le parcours — l'oubli à la déconnexion
   * (`client/sign-out/`). Les effets ci-dessus effacent alors leurs clés au
   * lieu d'y réécrire ce qu'un écran encore monté tenait.
   */
  forget(): void {
    this.pinnedHouse = null;
    this.choice.set(null);
    this.draft.set(null);
    this.movedToFirstDay.set(null);
  }
}
