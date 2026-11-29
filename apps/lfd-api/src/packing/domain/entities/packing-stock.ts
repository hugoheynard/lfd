import type { SaleUnit } from "@lfd/money";

import {
  PackedResupplyStockInconsistentError,
  StockReservationQuantityInvalidError,
} from "../errors/packing-resupply-errors.js";
import {
  PackedStockInconsistentError,
  PackingStockOverdrawnError,
  ReserveShopQuantityInvalidError,
  StockMoveQuantityInvalidError,
  ReserveShortForShopError,
} from "../errors/packing-shop-release-errors.js";
import {
  MissingBeyondFreeError,
  RecoveredBeyondMissingError,
} from "../errors/packing-problem-errors.js";
import { LineNotProducedYetError } from "../errors/packing-station-errors.js";
import { shortfall } from "../services/placement.js";
import {
  availableTo,
  awaitingOvenOf,
  reservedOf,
  type StockReservationSnapshot,
} from "../services/stock-reservations.js";

/** L'état d'une réserve, tel que l'adaptateur l'écrit et le relit. */
export interface PackingStockSnapshot {
  readonly serviceDay: string;
  readonly sku: string;
  /** Σ des remises reçues du fournil. */
  readonly received: number;
  /** Σ des pièces rendues au fournil. */
  readonly returned: number;
  /** Les pièces au bac, tous bacs confondus — une SOMME, pas une ligne. */
  readonly packed: number;
  /** Σ des pièces envoyées en boutique (plan A1, lot A1.4). */
  readonly sentToShop: number;
  /** Les réservations des réassorts lancés (R4b), levées comprises. */
  readonly reservations: readonly StockReservationSnapshot[];
  /**
   * Les pièces dites absentes par « Problème », mises de côté : ni une
   * commande, ni un retour, ni une boutique, ni un réassort ne les prend.
   * Absent = 0.
   */
  readonly missing?: number;
}

/** Ce qu'une correction du fournil a fait de la réserve. */
export interface ReceivedCorrection {
  /** Les pièces mises de côté comme absentes, qu'elle explique. */
  readonly fromMissing: number;
  /** Les pièces libres qu'elle retire. */
  readonly fromFree: number;
  /** Ce qu'aucune des deux ne couvre : la réserve n'a pas baissé d'autant. */
  readonly uncovered: number;
}

/**
 * **La réserve d'un article pour une journée** — l'agrégat qui porte
 * l'invariant du colisage : `au bac + envoyé en boutique ≤ reçu − rendu` (plan
 * `documentation/colisage/colisage.md`, §10.1, §11 SÉRIEUX).
 *
 * Elle est LA ligne verrouillée : la mise au bac et le retour passent tous les
 * deux par elle, sous `SELECT … FOR UPDATE`, et c'est ce qui ferme la course du
 * §9 — deux postes ne prennent pas les mêmes douze croissants, et le fournil ne
 * reprend jamais ce qui est déjà dans un bac.
 *
 * `packed` est une somme : le jour où une ligne se répartira entre plusieurs
 * bacs (K2b), la réserve ne changera pas de forme.
 *
 * **La réservation d'un réassort lancé** (R4b, Q7) passe sous le même verrou :
 * le libre des commandes et des retours retire ce que les réservations
 * retiennent encore, et une fiche « au plus tôt » prend la sienne avant
 * tout le monde. Une réservation ne prend JAMAIS une pièce déjà au bac : si
 * le four n'a pas encore remis assez, elle attend les remises suivantes
 * (« en attente du four »), et le libre des commandes reste à zéro d'ici là.
 *
 * **Le manquant** (`missing`) : les pièces que la réserve compte reçues mais
 * que le poste a dites absentes (« Problème »). Mises de côté, elles sortent
 * du libre et de ce qu'un réassort peut prendre ; des pièces retrouvées y
 * reviennent (`recover`). Sans quoi le « Tout est prêt » d'une autre commande
 * prendrait des pièces que personne n'a sous la main.
 *
 * ⚠️ Le `packed` d'une RÉSERVATION n'est pas écrit par le dépôt de la réserve :
 * il se relit de la ligne de la fiche (`reservationsOn`, vérifié le
 * 2026-11-03). `takeForResupply` et `releaseFromResupply` le tiennent à jour
 * en mémoire seulement — leur appelant DOIT écrire la ligne de la fiche dans
 * la même unité de travail, sans quoi la prochaine relecture le perd.
 */
export class PackingStock {
  private constructor(
    readonly serviceDay: string,
    readonly sku: string,
    private receivedValue: number,
    private returnedValue: number,
    private packedValue: number,
    private sentToShopValue: number,
    private reservationsValue: readonly StockReservationSnapshot[],
    private missingValue: number,
  ) {}

  /**
   * Relit une réserve, et refuse une réserve à découvert (audit final du
   * réassort, 2026-11-03) : l'invariant que les gestes tiennent l'est aussi
   * à la relecture, sans quoi une ligne écrite hors de l'agrégat le romprait
   * en silence.
   *
   * @throws {PackingStockOverdrawnError} `au bac + rendu + envoyé + manquant > reçu`.
   */
  static fromSnapshot(snapshot: PackingStockSnapshot): PackingStock {
    const missing = snapshot.missing ?? 0;
    if (snapshot.packed + snapshot.returned + snapshot.sentToShop + missing > snapshot.received) {
      throw new PackingStockOverdrawnError(snapshot.serviceDay, snapshot.sku, {
        ...snapshot,
        missing,
      });
    }
    return new PackingStock(
      snapshot.serviceDay,
      snapshot.sku,
      snapshot.received,
      snapshot.returned,
      snapshot.packed,
      snapshot.sentToShop,
      snapshot.reservations,
      missing,
    );
  }

  get received(): number {
    return this.receivedValue;
  }

  get returned(): number {
    return this.returnedValue;
  }

  get packed(): number {
    return this.packedValue;
  }

  get sentToShop(): number {
    return this.sentToShopValue;
  }

  /** Les pièces mises de côté comme absentes. */
  get missing(): number {
    return this.missingValue;
  }

  get reservations(): readonly StockReservationSnapshot[] {
    return this.reservationsValue;
  }

  /** Ce que les réservations retiennent encore. */
  get reserved(): number {
    return reservedOf(this.reservationsValue);
  }

  /**
   * Ce qui peut encore aller au bac d'une commande, être rendu ou envoyé en
   * boutique — hors des pièces réservées et des pièces mises de côté comme
   * absentes. Jamais négatif.
   */
  get free(): number {
    return Math.max(
      0,
      this.received -
        this.returnedValue -
        this.packedValue -
        this.sentToShopValue -
        this.missingValue -
        this.reserved,
    );
  }

  /**
   * **« Problème » : des pièces sont absentes** — elles quittent le libre et
   * sont mises de côté (D6). Seulement du libre : une pièce au bac en sort
   * d'abord (`release`), une pièce réservée n'est pas à la commande.
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   * @throws {MissingBeyondFreeError} le libre ne couvre pas la quantité.
   */
  setAside(quantity: number, productName: string, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    if (quantity > this.free) {
      throw new MissingBeyondFreeError(productName, this.free, quantity, unit);
    }
    this.missingValue += quantity;
  }

  /**
   * **Des pièces retrouvées** reviennent au libre, au plus ce qui a été mis
   * de côté.
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   * @throws {RecoveredBeyondMissingError} plus que les pièces mises de côté.
   */
  recover(quantity: number, productName: string, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    if (quantity > this.missingValue) {
      throw new RecoveredBeyondMissingError(productName, this.missingValue, quantity, unit);
    }
    this.missingValue -= quantity;
  }

  /**
   * **Le fournil corrige sa déclaration** : `quantity` pièces reçues n'ont
   * jamais existé, et le reçu baisse — jamais à découvert.
   *
   * Dans l'ordre : elles expliquent d'abord le manquant (la même pièce, dite
   * absente au colisage puis corrigée au fournil, ne se compte pas deux
   * fois), puis le libre. Le reste est dans un sac, réservé, rendu ou parti
   * en boutique : la réserve n'y touche pas, l'appelant le signale.
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   */
  correctReceived(quantity: number): ReceivedCorrection {
    this.ensureMovable(quantity, "piece");
    const fromMissing = Math.min(quantity, this.missingValue);
    this.missingValue -= fromMissing;
    this.receivedValue -= fromMissing;
    const fromFree = Math.min(quantity - fromMissing, this.free);
    this.receivedValue -= fromFree;
    return { fromMissing, fromFree, uncovered: quantity - fromMissing - fromFree };
  }

  /**
   * Des pièces — ou des grammes, au poids — entrent dans le bac d'une
   * commande. `unit` est celle de la ligne, comme pour `takeForResupply` :
   * les refus disent « grammes » et « 1,25 kg », jamais « 1250 » pièces.
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   * @throws {LineNotProducedYetError} la réserve ne les couvre pas — le refus
   *   dit combien il en manque, comme l'ancien poste.
   */
  take(quantity: number, productName: string, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    const missing = shortfall(this.free, quantity);
    if (missing > 0) {
      throw new LineNotProducedYetError(productName, missing, unit);
    }
    this.packedValue += quantity;
  }

  /**
   * **Un réassort lancé réserve** (R4b) : il retient `quantity` pièces de la
   * réserve, qu'elles soient déjà sorties du four ou non — jamais refusé pour
   * manque, puisqu'il ne prend rien au bac. Une réservation existante, même
   * levée, reste telle quelle : le rejeu du fait ne réserve pas deux fois.
   *
   * @returns `true` si la réservation est neuve.
   * @throws {StockReservationQuantityInvalidError} pas un entier > 0.
   */
  reserve(resupplyId: string, quantity: number, at: Date, unit: SaleUnit): boolean {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new StockReservationQuantityInvalidError(this.sku, quantity, unit);
    }
    if (this.reservationsValue.some((reservation) => reservation.resupplyId === resupplyId)) {
      return false;
    }
    this.reservationsValue = [
      ...this.reservationsValue,
      { resupplyId, quantity, packed: 0, reservedAt: at, releasedAt: null },
    ];
    return true;
  }

  /**
   * La fiche est close : sa réservation se lève, et ce qu'elle n'a pas
   * emballé redevient libre. Rien à lever (un réassort du soir, ou déjà
   * levée) : `false`.
   */
  lift(resupplyId: string, at: Date): boolean {
    const own = this.reservationsValue.find((reservation) => reservation.resupplyId === resupplyId);
    if (own === undefined || own.releasedAt !== null) {
      return false;
    }
    this.reservationsValue = this.reservationsValue.map((reservation) =>
      reservation === own ? { ...own, releasedAt: at } : reservation,
    );
    return true;
  }

  /**
   * **Une fiche de réassort emballe** : elle prend sur sa propre réservation,
   * jamais sur celle d'un réassort lancé avant elle (servi le premier) ; une
   * fiche du soir n'a que le libre des commandes.
   *
   * @throws {LineNotProducedYetError} le four n'a pas encore remis assez.
   */
  takeForResupply(resupplyId: string, quantity: number, productName: string, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    const missing = shortfall(availableTo(this, this.reservationsValue, resupplyId), quantity);
    if (missing > 0) {
      throw new LineNotProducedYetError(productName, missing, unit);
    }
    this.packedValue += quantity;
    this.shiftOwnPacked(resupplyId, quantity);
  }

  /**
   * La fiche emballe moins : les pièces reviennent, à sa réservation d'abord.
   *
   * @throws {PackedResupplyStockInconsistentError} elle rendrait plus que ce
   *   que la réserve compte au bac, ou que sa réservation a emballé.
   */
  releaseFromResupply(resupplyId: string, quantity: number, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    const own = this.reservationsValue.find((reservation) => reservation.resupplyId === resupplyId);
    const ceiling = Math.min(this.packedValue, own?.packed ?? this.packedValue);
    if (quantity > ceiling) {
      throw new PackedResupplyStockInconsistentError(this.sku, ceiling, quantity);
    }
    this.packedValue -= quantity;
    this.shiftOwnPacked(resupplyId, -quantity);
  }

  /** @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire. */
  private ensureMovable(quantity: number, unit: SaleUnit): void {
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new StockMoveQuantityInvalidError(this.sku, quantity, unit);
    }
  }

  /** Ce que la réservation de `resupplyId` attend encore du four. */
  awaitingOven(resupplyId: string): number {
    return awaitingOvenOf(this, this.reservationsValue, resupplyId);
  }

  /**
   * **Des pièces sortent de la réserve vers une boutique** (plan A1, lot
   * A1.4) — le pain rendu par une annulation, ou tout surplus. Seulement du
   * libre : jamais une pièce au bac, ni une pièce qu'un réassort lancé
   * retient.
   *
   * @throws {ReserveShopQuantityInvalidError} pas un entier > 0.
   * @throws {ReserveShortForShopError} le libre ne couvre pas la quantité.
   */
  sendToShop(quantity: number, productName: string): void {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ReserveShopQuantityInvalidError(productName, quantity);
    }
    if (shortfall(this.free, quantity) > 0) {
      throw new ReserveShortForShopError(productName, this.serviceDay, this.free, quantity);
    }
    this.sentToShopValue += quantity;
  }

  /**
   * Des pièces — ou des grammes, au poids — ressortent d'un bac et
   * redeviennent disponibles. `unit` est celle de la ligne, comme pour
   * `take` : le refus d'une quantité invalide dit « grammes », pas « pièces ».
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   * @throws {PackedStockInconsistentError} plus que la réserve ne compte au bac.
   */
  release(quantity: number, unit: SaleUnit): void {
    this.ensureMovable(quantity, unit);
    if (quantity > this.packedValue) {
      throw new PackedStockInconsistentError(this.sku, this.packedValue, quantity, unit);
    }
    this.packedValue -= quantity;
  }

  /**
   * **Des pièces au bac d'une commande qui ne partira jamais, d'un jour
   * passé**, sont mises de côté (`plan-pointage-avant-facture.md`, § 30 S2 ;
   * `undeliveredGoodsOf`) : elles quittent le bac et passent au manquant, sans
   * jamais repasser par le libre — la réserve d'un jour passé ne sert plus, la
   * rendre gonflerait un stock qui n'existe plus. L'invariant `au bac + rendu + envoyé + manquant ≤ reçu`
   * tient : ce qui sort du bac entre au manquant.
   *
   * @throws {StockMoveQuantityInvalidError} négatif ou fractionnaire.
   * @throws {PackedStockInconsistentError} plus que la réserve ne compte au bac.
   */
  setAsidePacked(quantity: number, unit: SaleUnit): void {
    this.release(quantity, unit);
    this.missingValue += quantity;
  }

  /**
   * **Le colisage décide d'un retour** : il rend ce qui n'est pas au bac, au
   * plus ce qu'on lui demande (§10.2). `0` est un refus — tout est au bac —,
   * jamais une erreur : c'est une réponse, que le fournil affiche (Q5).
   *
   * @returns les pièces rendues.
   */
  giveBack(requested: number): number {
    const returned = Math.max(0, Math.min(requested, this.free));
    this.returnedValue += returned;
    return returned;
  }

  toSnapshot(): PackingStockSnapshot {
    return {
      serviceDay: this.serviceDay,
      sku: this.sku,
      received: this.receivedValue,
      returned: this.returnedValue,
      packed: this.packedValue,
      sentToShop: this.sentToShopValue,
      reservations: this.reservationsValue,
      missing: this.missingValue,
    };
  }

  private shiftOwnPacked(resupplyId: string, delta: number): void {
    this.reservationsValue = this.reservationsValue.map((reservation) =>
      reservation.resupplyId === resupplyId
        ? { ...reservation, packed: reservation.packed + delta }
        : reservation,
    );
  }
}
