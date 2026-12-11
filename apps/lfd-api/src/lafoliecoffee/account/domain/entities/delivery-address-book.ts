import type { DeliveryAddressPayload, DeliverySpecs, GpsPoint } from "@lfd/contracts";
import type { AddressPointKind, CrateDelivery, DoorstepRule } from "@lfd/backoffice-contracts";

import { CompanyAddressNotFoundError } from "../errors/account-errors.js";
import { addressPointOf } from "../value-objects/address-point.js";
import { crateDeliveryOf } from "../value-objects/crate-delivery.js";
import {
  canonical,
  ensureCustomerKeepsExactTime,
  linesOf,
  type PostalLines,
  specsOf,
} from "./delivery-address-payload.js";

export type { PostalLines } from "./delivery-address-payload.js";

/** Une adresse de livraison telle que le carnet la porte. */
export interface DeliveryAddress {
  readonly id: string;
  readonly lines: PostalLines;
  readonly specs: DeliverySpecs;
  /**
   * Le client autorise le livreur à déposer sans personne
   * (`a-la-porte.md`, AP-D5). Hors de `specs` : la charge d'édition
   * réécrit les consignes d'un bloc, et ne doit jamais le remettre à `false`.
   */
  readonly depositAllowed: boolean;
  /**
   * La décision réglée d'avance à la porte, redéfinie ici par le commercial
   * (`a-la-porte.md`, B3 bis) ; `null` : hérite du réglage global.
   */
  readonly doorstepRule: DoorstepRule | null;
  /**
   * La récupération de contenant : quand le contenant se récupère ; `null` : pas en
   * caisse. Une consigne affichée seulement, posée par le commercial.
   */
  readonly crateDelivery: CrateDelivery | null;
  /**
   * Où le livreur se gare (§6) ; `null` : nulle part de connu. Hors de
   * `specs` pour la raison de {@link depositAllowed}.
   */
  readonly parking: GpsPoint | null;
  readonly createdAt: Date;
  /** `null` tant qu'elle est au carnet. Jamais de DELETE physique. */
  readonly archivedAt: Date | null;
}

/** De quoi rehydrater le carnet depuis la base. */
export interface ReconstituteBookInput {
  readonly companyId: string;
  readonly entries: readonly DeliveryAddress[];
  readonly defaultId: string | null;
}

/** L'état complet du carnet, tel que l'adaptateur doit l'écrire. */
export interface DeliveryBookState {
  readonly companyId: string;
  /** Toutes les entrées, archivées comprises — l'adaptateur écrit l'ensemble. */
  readonly entries: readonly DeliveryAddress[];
  /** L'unique adresse par défaut, ou `null` si le carnet est vide. */
  readonly defaultId: string | null;
}

/**
 * **Le carnet d'adresses de livraison d'une entreprise.**
 *
 * L'agrégat existe pour une seule raison : « exactement une adresse par défaut »
 * est une règle du **carnet**, pas d'une adresse. Tant qu'elle vivait dans un
 * `isDefault` par ligne, elle ne pouvait qu'être *vérifiée* — par quatre méthodes
 * SQL qui démotaient les autres lignes à la main, chacune pouvant oublier.
 *
 * Ici elle n'est plus vérifiée : elle est **inexprimable**. Le défaut est un
 * `defaultId` unique porté par le carnet, donc deux adresses par défaut n'ont
 * pas de représentation. Ce que le code ne peut pas dire, aucune revue n'a à le
 * relire.
 *
 * Les quatre autres règles, elles, restent des règles — et sont ici :
 *
 * - la **première** livraison devient le défaut, qu'elle le demande ou non ;
 * - une **modification** peut promouvoir, jamais rétrograder (rétrograder sans
 *   désigner de remplaçante laisserait le carnet sans défaut) ;
 * - **archiver** le défaut promeut la plus ancienne restante ;
 * - archiver la **dernière** laisse un carnet sans défaut, et c'est légitime :
 *   c'est le seul état où `defaultId` vaut `null`.
 *
 * ⚠️ **Deux gestes simultanés : le second est refusé.** Ce paragraphe disait
 * que « le dernier écrivain gagne » et que l'invariant tenait. C'était vrai de
 * deux DÉSIGNATIONS, faux d'une adresse AJOUTÉE par défaut pendant qu'on en
 * désigne une autre : le second carnet ignorait la ligne neuve, et l'index
 * « un seul défaut » refusait (409 sans explication). Et chaque geste réécrit
 * le carnet entier : le second effaçait le premier. Depuis le 2026-10-07,
 * l'adaptateur verrouille la société et refuse un carnet relu depuis
 * (`DeliveryAddressBookStaleError`, « rechargez »).
 */
export class DeliveryAddressBook {
  private constructor(
    private readonly companyIdValue: string,
    private readonly entries: BookEntry[],
    private defaultIdValue: string | null,
  ) {}

  /** Rehydrate le carnet depuis la base. */
  static reconstitute(input: ReconstituteBookInput): DeliveryAddressBook {
    const entries = input.entries.map((entry) => ({ ...entry }));
    const book = new DeliveryAddressBook(input.companyId, entries, input.defaultId);
    // Un carnet lu peut arriver bancal — il a été écrit par l'ancien modèle, où
    // rien n'empêchait un défaut archivé ou aucun défaut du tout. On le redresse
    // à la lecture plutôt que de propager l'incohérence dans les écrans.
    book.settleDefault();
    return book;
  }

  /** L'entreprise à qui ce carnet appartient — le mur. */
  companyId(): string {
    return this.companyIdValue;
  }

  /** Les adresses encore au carnet, la plus ancienne d'abord. */
  deliveries(): readonly DeliveryAddress[] {
    return this.active().map((entry) => ({ ...entry }));
  }

  /** L'adresse par défaut, ou `null` quand le carnet est vide. */
  defaultId(): string | null {
    return this.defaultIdValue;
  }

  /**
   * Ajoute une adresse. L'identifiant vient de l'`IdGenerator` et l'instant du
   * `Clock` : l'agrégat ne fabrique ni l'un ni l'autre (§3.2).
   *
   * Elle devient le défaut si elle le demande — ou si le carnet était vide, car
   * un carnet non vide sans défaut n'a pas de sens pour la suite.
   *
   * @throws {InvalidDeliveryStopMinutesError} un temps de livraison sur place hors bornes.
   */
  add(id: string, payload: DeliveryAddressPayload, createdAt: Date): void {
    const specs = specsOf(payload, null);
    const first = this.active().length === 0;
    this.entries.push({
      id,
      lines: linesOf(payload),
      specs,
      // Personne n'a encore rien autorisé : le dépôt se règle à part.
      depositAllowed: false,
      doorstepRule: null,
      crateDelivery: null,
      parking: null,
      createdAt,
      archivedAt: null,
    });
    if (payload.isDefault || first) {
      this.defaultIdValue = id;
    }
  }

  /**
   * {@link add}, demandé par le client lui-même : l'heure précise ne s'y pose pas.
   *
   * @throws {ExactDeliveryTimeReservedError} la charge demande une heure précise.
   */
  addByCustomer(id: string, payload: DeliveryAddressPayload, createdAt: Date): void {
    ensureCustomerKeepsExactTime(payload, null);
    this.add(id, payload, createdAt);
  }

  /**
   * Remplace une adresse du carnet.
   *
   * La charge ne peut que **promouvoir** : `isDefault: false` sur l'adresse par
   * défaut ne la rétrograde pas. Rétrograder sans désigner de remplaçante
   * laisserait le carnet sans défaut — on retire un défaut en en donnant un
   * autre, jamais en enlevant celui-là.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   * @throws {InvalidDeliveryStopMinutesError} un temps de livraison sur place hors bornes.
   * @returns `false` quand l'adresse est déjà celle-là : rien n'a changé.
   */
  edit(addressId: string, payload: DeliveryAddressPayload): boolean {
    const entry = this.require(addressId);
    const specs = specsOf(payload, entry.specs);
    const lines = linesOf(payload);
    const promoted = payload.isDefault && this.defaultIdValue !== addressId;
    if (
      !promoted &&
      canonical(lines) === canonical(entry.lines) &&
      canonical(specs) === canonical(entry.specs)
    ) {
      return false;
    }
    entry.lines = lines;
    entry.specs = specs;
    if (payload.isDefault) {
      this.defaultIdValue = addressId;
    }
    return true;
  }

  /**
   * {@link edit}, demandé par le client lui-même : l'heure précise reste celle
   * que l'équipe a réglée.
   *
   * @throws {ExactDeliveryTimeReservedError} la charge touche à l'heure précise.
   */
  editByCustomer(addressId: string, payload: DeliveryAddressPayload): boolean {
    ensureCustomerKeepsExactTime(payload, this.require(addressId).specs);
    return this.edit(addressId, payload);
  }

  /**
   * Redéfinit — ou rend au réglage global (`null`) — la décision réglée
   * d'avance à la porte (B3 bis, LB-Q6). Le seul chemin qui l'écrit ; `false` quand rien ne change.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   */
  setDoorstepRule(addressId: string, rule: DoorstepRule | null): boolean {
    const entry = this.require(addressId);
    if (entry.doorstepRule === rule) {
      return false;
    }
    entry.doorstepRule = rule;
    return true;
  }

  /**
   * Pose, change ou retire (`null`) la récupération de contenant — heure fixe,
   * créneau ou échéance. Le seul chemin qui l'écrit ; `false` quand rien ne change.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   * @throws {InvalidCratePickupTimeError} une heure qui n'est pas `HH:MM`.
   * @throws {InvalidCratePickupSlotError} un créneau qui ne finit pas après son début.
   */
  setCrateDelivery(addressId: string, crate: CrateDelivery | null): boolean {
    const entry = this.require(addressId);
    const checked = crate === null ? null : crateDeliveryOf(crate);
    if (canonical(entry.crateDelivery) === canonical(checked)) {
      return false;
    }
    entry.crateDelivery = checked;
    return true;
  }

  /**
   * Corrige un point de l'adresse depuis une suggestion des livraisons
   * (`gps-y-aller-et-position.md`, §6) : la **porte** devient le point GPS
   * des consignes — celui qui passe avant le géocodage —, le **stationnement**
   * sa colonne à part. Le seul chemin qui écrit le stationnement.
   *
   * Rend `false` quand le point est déjà celui-là — rien à journaliser.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   * @throws {InvalidAddressPointError} un point hors des bornes terrestres.
   */
  correctPoint(addressId: string, kind: AddressPointKind, point: GpsPoint): boolean {
    const entry = this.require(addressId);
    const checked = addressPointOf(point);
    const current = kind === "door" ? entry.specs.gps : entry.parking;
    if (current !== null && current.lat === checked.lat && current.lng === checked.lng) {
      return false;
    }
    if (kind === "door") {
      entry.specs = { ...entry.specs, gps: checked };
    } else {
      entry.parking = checked;
    }
    return true;
  }

  /**
   * Archive une adresse. Si c'était le défaut, la plus ancienne restante prend
   * la place — et si aucune ne reste, le carnet se retrouve sans défaut, ce qui
   * est le seul état où c'est correct.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   */
  archive(addressId: string, at: Date): void {
    const entry = this.require(addressId);
    entry.archivedAt = at;
    this.settleDefault();
  }

  /**
   * Désigne l'adresse par défaut.
   *
   * @throws {CompanyAddressNotFoundError} l'adresse n'est pas à ce carnet.
   * @returns `false` quand elle l'est déjà : rien n'a changé.
   */
  makeDefault(addressId: string): boolean {
    this.require(addressId);
    if (this.defaultIdValue === addressId) {
      return false;
    }
    this.defaultIdValue = addressId;
    return true;
  }

  /**
   * L'adresse `addressId` est-elle encore au carnet ? Sert au handler à savoir
   * si la **préférence de livraison** de la société vient de désigner le vide :
   * `Company` porte cette préférence, ce carnet ne la connaît pas, et deux
   * agrégats se coordonnent par leur handler — jamais en s'important l'un l'autre.
   */
  holds(addressId: string): boolean {
    return this.active().some((entry) => entry.id === addressId);
  }

  /** L'état à écrire — les archivées comprises, l'adaptateur écrit l'ensemble. */
  toPersistence(): DeliveryBookState {
    return {
      companyId: this.companyIdValue,
      entries: this.entries.map((entry) => ({ ...entry })),
      defaultId: this.defaultIdValue,
    };
  }

  /** Les entrées encore au carnet, la plus ancienne d'abord. */
  private active(): BookEntry[] {
    return this.entries
      .filter((entry) => entry.archivedAt === null)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  }

  /** L'entrée visée, ou l'absence — une adresse archivée est déjà absente. */
  private require(addressId: string): BookEntry {
    const entry = this.active().find((candidate) => candidate.id === addressId);
    if (entry === undefined) {
      throw new CompanyAddressNotFoundError(addressId);
    }
    return entry;
  }

  /** Ramène `defaultId` sur une adresse vivante : la plus ancienne à défaut. */
  private settleDefault(): void {
    const active = this.active();
    if (active.some((entry) => entry.id === this.defaultIdValue)) {
      return;
    }
    this.defaultIdValue = active[0]?.id ?? null;
  }
}

/** L'entrée telle que l'agrégat la mute — les lignes et les consignes changent. */
interface BookEntry {
  readonly id: string;
  lines: PostalLines;
  specs: DeliverySpecs;
  depositAllowed: boolean;
  doorstepRule: DoorstepRule | null;
  crateDelivery: CrateDelivery | null;
  parking: GpsPoint | null;
  readonly createdAt: Date;
  archivedAt: Date | null;
}
