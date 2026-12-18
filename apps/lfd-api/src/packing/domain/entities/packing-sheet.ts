import {
  BagOnDeliveryError,
  ContainersCountedError,
  ProposalOverContainersError,
  UnallocatedLinesError,
} from "../errors/packing-container-errors.js";
import {
  ContainerCeilingReachedError,
  PackedOrderSealedError,
  PackingLineNotFoundError,
} from "../errors/packing-station-errors.js";
import {
  ShortfallAlreadyAuthorizedError,
  ShortfallAwaitingDecisionError,
  ShortfallContentsChangedError,
  ShortfallSheetSealedError,
} from "../errors/packing-shortfall-errors.js";
import {
  PackingSheetHandedOverError,
  ProblemAfterDecisionError,
  ProblemOutsideSimplePickupError,
} from "../errors/packing-problem-errors.js";
import { AllReadyOutsideSimplePickupError } from "../errors/packing-all-ready-errors.js";
import {
  PackingSheetHasLiveContainersError,
  PackingSheetWithdrawnError,
} from "../errors/packing-withdrawal-errors.js";
import { FIRST_SHIPMENT_RANK } from "../../../production/channels/packing/index.js";
import { missingOptionsOf, type SaidMissingOptions } from "../services/missing-options.js";
import {
  type ShortfallRefusal,
  shortfallRefusalError,
  type ShortfallStanding,
} from "../services/shortfall-standing.js";
import { type DueRevision, type RevisedDue, revisedDueOf } from "../services/revised-due.js";
import {
  type AuthorizedLine,
  authorizedLinesOf,
  type ShortfallLine,
  shortfallOf,
} from "../services/shortfall.js";
import { type PackingTrackingLevel, readTrackingLevel } from "./packing-tracking-level.js";
import {
  type ContainerLine,
  type ContainerMark,
  OrderContents,
  type PackingContainerState,
} from "./order-contents.js";

import {
  type ContainerMode,
  MAX_CONTAINERS_PER_ORDER,
  type PackingSheetSnapshot,
  type SheetLine,
  type SheetLineMark,
  type SheetMark,
} from "./packing-sheet.snapshot.js";

export {
  type ContainerMode,
  MAX_CONTAINERS_PER_ORDER,
  type PackingSheetSnapshot,
  type SheetLine,
  type SheetLineMark,
  type SheetMark,
};

/**
 * **Le bac d'une commande** — l'agrégat du poste de colisage (plan
 * `documentation/colisage/colisage.md`, K2, §12.2).
 *
 * Une ligne est réversible tant que le bac est ouvert ; un bac fermé ne bouge
 * plus parce que le commerce a annoncé « prête » ; les contenants sont bornés.
 *
 * 🔴 **Une commande `counted` est en lecture seule** depuis K3c
 * (`colisage.md` §17.3, §17.6) : colisée avec l'ancien poste,
 * elle ne se ferme, ne se rouvre ni ne se remplit plus ici
 * (`ContainersCountedError`). La coche, le compte « + / − » et le total de
 * containers sont partis avec l'ancien poste.
 *
 * 🔴 **Une feuille retirée ne bouge plus** (plan A1, § 2.3) : chaque méthode
 * qui mute — et les deux lectures qui préparent un geste, `lineToTouch` et
 * `liveContainer` — commence par `assertNotWithdrawn`. Un test lit le
 * prototype : une méthode ajoutée sans la garde le fait rougir.
 *
 * Ce qu'il ne décide PAS : si la marchandise existe. C'est la réserve
 * (`PackingStock`) qui le dit ; le service du poste les fait parler ensemble,
 * sous verrou.
 */
export class PackingSheet {
  private readonly contents: OrderContents;

  private constructor(
    readonly serviceDay: string,
    readonly orderId: string,
    /** Le rang de l'envoi colisé — 1 = la commande (L3b). */
    readonly rank: number,
    readonly reference: string,
    private packedValue: SheetMark | null,
    private containersValue: number,
    private linesValue: readonly SheetLine[],
    readonly containerMode: ContainerMode,
    containerList: readonly PackingContainerState[],
    readonly fulfillmentMethod: "pickup" | "delivery",
    private shortfallValue: Date | null,
    private authorizedValue: Date | null,
    private withdrawnValue: Date | null,
    private readonly fixedLevel: PackingTrackingLevel | null,
    private handedOverValue: Date | null,
  ) {
    this.contents = OrderContents.of(reference, containerList);
  }

  static fromSnapshot(snapshot: PackingSheetSnapshot): PackingSheet {
    return new PackingSheet(
      snapshot.serviceDay,
      snapshot.orderId,
      snapshot.rank ?? FIRST_SHIPMENT_RANK,
      snapshot.reference,
      snapshot.packed,
      snapshot.containers,
      snapshot.lines,
      snapshot.containerMode,
      snapshot.containerList,
      snapshot.fulfillmentMethod,
      snapshot.shortfallReportedAt ?? null,
      snapshot.shortfallAuthorizedAt ?? null,
      snapshot.withdrawnAt ?? null,
      snapshot.trackingLevel ?? null,
      snapshot.handedOverAt ?? null,
    );
  }

  get packed(): SheetMark | null {
    return this.packedValue;
  }

  get containers(): number {
    return this.containerMode === "listed" ? this.contents.liveCount : this.containersValue;
  }

  get containerList(): readonly PackingContainerState[] {
    return this.contents.containers;
  }

  get lines(): readonly SheetLine[] {
    return this.linesValue;
  }

  /**
   * La ligne qu'on s'apprête à mettre au bac ou à en ressortir — sans muter.
   *
   * @throws {PackedOrderSealedError} le bac est fermé.
   * @throws {PackingLineNotFoundError} ce SKU n'est pas sur ce bon.
   */
  lineToTouch(sku: string): SheetLine {
    this.assertNotWithdrawn();
    this.assertOpen();
    const line = this.linesValue.find((candidate) => candidate.sku === sku);
    if (line === undefined) {
      throw new PackingLineNotFoundError(sku, this.reference);
    }
    return line;
  }

  /**
   * Le bac est fermé — le fait irréversible du colisage.
   *
   * « Déjà fait » n'est pas un refus : c'est une réannonce (le rescan répare un
   * abonné perdu), décidée par l'appelant. La signature rendue est alors celle
   * d'ORIGINE, jamais celle du rescan.
   *
   * @throws {ContainersCountedError} une commande colisée avec l'ancien poste.
   * @throws {ShortfallAwaitingDecisionError} un manque est signalé, le bac est
   *   incomplet : le commerce n'a pas encore décidé (Hugo, 2026-10-25).
   * @throws {UnallocatedLinesError} une ligne n'est pas entièrement répartie.
   */
  seal(mark: SheetMark): { readonly mark: SheetMark; readonly fresh: boolean } {
    this.assertNotWithdrawn();
    this.assertListed();
    if (this.packedValue !== null) {
      return { mark: this.packedValue, fresh: false };
    }
    // Les pièces arrivées : le bac complet se ferme, et le signal s'efface.
    if (this.shortfallValue !== null && this.contents.unallocated(this.linesValue).length > 0) {
      throw new ShortfallAwaitingDecisionError(this.reference);
    }
    this.assertAllAllocated();
    this.packedValue = mark;
    // Fermé complet : un manque signalé n'a plus lieu d'être (E6a).
    this.shortfallValue = null;
    return { mark, fresh: true };
  }

  /**
   * **« Il manque »** (lot E6a, plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3) :
   * fige ce qui est au bac, ligne par ligne. Un second signalement remplace le
   * premier ; le bac reste ouvert, mais ne se ferme plus incomplet tant que le
   * commerce n'a pas décidé (`seal`, Hugo, 2026-10-25).
   *
   * `said` : les options des pièces manquantes, quand le coliseur les dit.
   *
   * @throws {PackedOrderSealedError} @throws {ContainersCountedError}
   * @throws {PackingLineNotFoundError} @throws {MissingOptionsRefusedError}
   * @throws {NothingShortError} chaque ligne due est entièrement répartie.
   */
  reportShortfall(at: Date, said: readonly SaidMissingOptions[] = []): readonly ShortfallLine[] {
    const standing = this.shortfallStanding;
    if (standing.kind === "refused") {
      throw shortfallRefusalError(standing.refusal, this.reference);
    }
    const missing = missingOptionsOf(
      this.reference,
      this.linesValue.map((line) => ({ line, packed: this.contents.allocatedOf(line.sku) })),
      said,
    );
    this.shortfallValue = at;
    return standing.lines.map((line) => {
      const options = missing.get(line.sku);
      return options === undefined ? line : { ...line, missingOptions: options };
    });
  }

  /**
   * Ce que « Il manque » ferait, sans muter — la règle de
   * {@link reportShortfall}, lue par l'aperçu du départ incomplet au comptoir
   * (C1b, Hugo, 2026-11-03). Un accesseur, pas un geste : il ne refuse pas une
   * feuille retirée, il le dit.
   */
  get shortfallStanding(): ShortfallStanding {
    // L'ordre des gardes d'avant l'extraction : retirée, fermée, comptée, autorisée.
    // Pas une méthode privée : le test du prototype y verrait un geste.
    const refusal: ShortfallRefusal | null =
      this.withdrawnValue !== null
        ? "withdrawn"
        : this.packedValue !== null
          ? "sealed"
          : this.containerMode !== "listed"
            ? "counted"
            : this.authorizedValue !== null
              ? "already_authorized"
              : null;
    if (refusal !== null) {
      return { kind: "refused", refusal };
    }
    const lines = shortfallOf(this.linesValue, (sku) => this.contents.allocatedOf(sku));
    return lines === null
      ? { kind: "refused", refusal: "nothing_short" }
      : { kind: "short", lines };
  }

  get shortfallReportedAt(): Date | null {
    return this.shortfallValue;
  }

  get shortfallAuthorizedAt(): Date | null {
    return this.authorizedValue;
  }

  /**
   * **Le départ incomplet décidé par le commerce** (E6b, plan E6 § 12.2 et
   * § 13) : vérifie que le bac contient EXACTEMENT les quantités décidées, puis
   * réduit chaque ligne due à ce qui est au bac — `seal` passe alors sans
   * exception à sa règle. La marque « manque » est levée sans fait : le
   * commerce résout lui-même son signal (aucun `shortfall_cleared`).
   *
   * @throws {ShortfallSheetSealedError} le bac est déjà fermé complet.
   * @throws {ContainersCountedError} @throws {ShortfallContentsChangedError}
   */
  authorizeShortfall(authorized: readonly AuthorizedLine[], mark: SheetMark): void {
    this.assertNotWithdrawn();
    if (this.packedValue !== null) {
      throw new ShortfallSheetSealedError(this.reference);
    }
    this.assertListed();
    const reduced = authorizedLinesOf(this.linesValue, authorized, (sku) =>
      this.contents.allocatedOf(sku),
    );
    if (reduced === null) {
      throw new ShortfallContentsChangedError(this.reference);
    }
    this.linesValue = reduced;
    // Une ligne devenue complète par la réduction est signée par la décision.
    for (const line of reduced) {
      this.markByAllocation(line, line.packed ?? { ...mark, initials: "" });
    }
    this.shortfallValue = null;
    this.authorizedValue = mark.at;
  }

  /**
   * **Révise les lignes dues** — l'équipe a changé les quantités d'une
   * commande déjà inscrite (A2,
   * `documentation/commandes/modification/modifier-une-commande.md`,
   * § 2.4 « Après l'inscription »). Bac ouvert seulement ; aucune ligne sous ce qui est déjà au bac.
   * Une ligne qui monte et n'est plus entièrement répartie perd sa marque
   * « au bac » ; une ligne qui descend jusqu'à ce qui est au bac la prend,
   * signée par la révision. Un manque signalé reste écrit (§ 2.4) : fermer
   * le bac complet l'effacera, comme aujourd'hui.
   *
   * Les options de chaque ligne suivent la révision (« dont 2 tranchés »,
   * `plan-options-de-commande.md`, § 4) ; elles ne touchent pas le bac.
   *
   * @returns les lignes dont la quantité a changé, de → à, et si une option a bougé.
   * @throws {PackedOrderSealedError} @throws {ContainersCountedError}
   * @throws {ShortfallAlreadyAuthorizedError} le départ incomplet est décidé.
   * @throws les refus de `revisedDueOf` : articles changés, sous le bac.
   */
  reviseDue(revisions: readonly DueRevision[], mark: SheetMark): RevisedDue {
    this.assertNotWithdrawn();
    this.assertListedAndOpen();
    if (this.authorizedValue !== null) {
      throw new ShortfallAlreadyAuthorizedError(this.reference);
    }
    const revised = revisedDueOf(this.reference, this.linesValue, revisions, (sku) =>
      this.contents.allocatedOf(sku),
    );
    this.linesValue = revised.lines;
    for (const line of revised.lines) {
      this.markByAllocation(line, line.packed ?? { ...mark, initials: "" });
    }
    return { changed: revised.changed, optionsChanged: revised.optionsChanged };
  }

  /**
   * **Rouvrir le rangement** d'un bac fermé (plan
   * `colisage/colisage.md`, §17.2, option b de Hugo).
   *
   * Seul le rangement rouvre : les lignes restent au bac, les contenants
   * restent pleins, la réserve ne bouge pas. Le commerce garde la commande
   * « prête » — aucun fait n'en part —, et la refermer ne republie rien de
   * neuf (même clé de fait, absorbée par la boîte d'envoi).
   *
   * Ce que l'agrégat ne sait pas — un bac chargé, une tournée partie — est
   * refusé AVANT par la livraison (`BinDesk`), dans la même unité de travail.
   * Une commande retirée par le client ne se rouvre jamais : ce qui était au
   * sac est parti avec lui.
   *
   * @returns `false` si le bac était déjà ouvert : rien à rouvrir, rien à écrire.
   * @throws {PackingSheetHandedOverError} le client a retiré la commande.
   * @throws {ContainersCountedError} une commande colisée avec l'ancien poste.
   */
  reopen(): boolean {
    this.assertNotWithdrawn();
    this.assertNotHandedOver();
    this.assertListed();
    if (this.packedValue === null) {
      return false;
    }
    this.packedValue = null;
    return true;
  }

  /**
   * **Retire la feuille** — l'annulation d'une commande inscrite (plan A1,
   * § 2.2) : l'appelant a d'abord annulé chaque contenant vivant, dans la même
   * transaction. Ensuite, plus rien ne la touche.
   *
   * @returns `false` si elle l'était déjà : un rejeu n'écrit rien.
   * @throws {PackedOrderSealedError} le bac est fermé : la commande est prête.
   * @throws {PackingSheetHasLiveContainersError} un contenant vit encore.
   */
  withdrawSheet(at: Date): boolean {
    if (this.withdrawnValue !== null) {
      return false;
    }
    this.assertOpen();
    if (this.contents.liveCount > 0) {
      throw new PackingSheetHasLiveContainersError(this.reference, this.contents.liveCount);
    }
    this.withdrawnValue = at;
    return true;
  }

  /**
   * **La commande ne partira jamais** — l'annulation constatée
   * (`le-pointage-et-les-rattrapages.md` S2), seule à l'appeler. C'est la
   * seule sortie d'une feuille FERMÉE : chaque contenant vivant est annulé,
   * puis la feuille est retirée. Ce que les contenants portaient, l'appelant
   * le rend à la réserve ou l'y met de côté, sous son verrou, selon le jour
   * (`undeliveredGoodsOf`).
   *
   * Les bacs de livraison des contenants sont annulés AVANT, par l'appelant,
   * chez la livraison : l'agrégat ne sait pas s'ils sont chargés.
   *
   * @returns ce que portaient les contenants annulés, contenant par contenant.
   * @throws {PackingSheetWithdrawnError} l'appelant écarte d'abord une feuille retirée.
   * @throws {PackingSheetHandedOverError} le client l'a retirée : ce qui était au sac est parti.
   * @throws {ContainersCountedError} colisée par l'ancien poste.
   */
  closeUndelivered(at: Date, by: string): readonly ContainerLine[] {
    this.assertNotWithdrawn();
    this.assertNotHandedOver();
    this.assertListed();
    const live = this.contents.containers.filter((container) => container.voided === null);
    const released = live.flatMap((container) => this.contents.void(container.id, { at, by }));
    // Retirée, plus fermée : une feuille retirée n'est jamais lue « colisée »
    // (`PrismaPackedOrdersReader` compte `packed_at`). La fermeture reste au journal.
    this.packedValue = null;
    this.withdrawnValue = at;
    return released;
  }

  /**
   * **L'envoi est parti sans que le bac soit fermé** — le retrait l'a remis
   * (Hugo, 2026-11-03, option b ; plan
   * `documentation/commandes/reliquat/reliquat.md`, §8). La
   * fiche n'attend plus rien : elle sort de la liste à coliser, telle quelle.
   *
   * - **Rien au bac** (aucun contenant vivant) : la feuille est RETIRÉE par
   *   son statut, comme une annulation — sans contenant à annuler, rien ne
   *   revient à la réserve. Plus aucun geste ne la touche.
   * - **Quelque chose au bac** : elle est FERMÉE telle quelle, sans exiger que
   *   tout soit réparti — ce qui est au bac est parti avec le client. Jamais
   *   retirée : annuler ses contenants rendrait à la réserve des pièces qui
   *   ont quitté la boutique.
   *
   * Dans tous les cas, la fiche retient l'instant du retrait : un sac fermé
   * ne se rouvre plus (`reopen`).
   *
   * Ne publie rien : `packing.order_packed` ferait rendre « prête » une
   * commande déjà retirée, et le commerce le refuserait en message mort.
   *
   * @returns ce qui a été écrit — `recorded` sur un bac déjà fermé ou une
   *   commande comptée par contenants (seul l'instant du retrait change),
   *   `unchanged` si le retrait était déjà retenu (rejeu du fait).
   * @throws {PackingSheetWithdrawnError} l'appelant écarte d'abord une
   *   feuille déjà retirée.
   */
  leaveAtHandover(mark: SheetMark): "withdrawn" | "sealed" | "recorded" | "unchanged" {
    this.assertNotWithdrawn();
    if (this.handedOverValue !== null) {
      return "unchanged";
    }
    this.handedOverValue = mark.at;
    if (this.packedValue !== null || this.containerMode !== "listed") {
      return "recorded";
    }
    if (this.contents.liveCount === 0) {
      this.withdrawnValue = mark.at;
      return "withdrawn";
    }
    this.packedValue = mark;
    return "sealed";
  }

  /**
   * Le niveau de suivi de la fiche, figé à sa naissance (plan des niveaux de
   * suivi du colisage, D3) : rien de figé se lit détaillé.
   */
  get trackingLevel(): PackingTrackingLevel {
    return readTrackingLevel(this.fixedLevel);
  }

  /** L'instant où le client a retiré la commande, ou `null`. */
  get handedOverAt(): Date | null {
    return this.handedOverValue;
  }

  /**
   * **« Problème » se pose-t-il ici ?** (D5) Seulement sur un retrait colisé
   * au niveau simple, pas encore retiré par le client, dont le départ
   * incomplet n'est pas déjà décidé.
   *
   * @throws {ProblemOutsideSimplePickupError} livraison, ou niveau détaillé.
   * @throws {PackingSheetHandedOverError} @throws {ProblemAfterDecisionError}
   * @throws {ContainersCountedError}
   */
  assertProblemAllowed(): void {
    this.assertNotWithdrawn();
    if (this.trackingLevel !== "simple" || this.fulfillmentMethod !== "pickup") {
      throw new ProblemOutsideSimplePickupError(this.reference);
    }
    this.assertNotHandedOver();
    this.assertListed();
    if (this.authorizedValue !== null) {
      throw new ProblemAfterDecisionError(this.reference);
    }
  }

  /**
   * **« Tout est prêt » se pose-t-il ici ?** (D4) Seulement sur un retrait
   * colisé au niveau simple et rangé en contenants. Une fiche déjà fermée
   * passe : le geste la réannonce, comme « Déclarer prête ».
   *
   * @throws {PackingSheetWithdrawnError} @throws {AllReadyOutsideSimplePickupError}
   * @throws {ContainersCountedError}
   */
  assertAllReadyAllowed(): void {
    this.assertNotWithdrawn();
    if (this.trackingLevel !== "simple" || this.fulfillmentMethod !== "pickup") {
      throw new AllReadyOutsideSimplePickupError(this.reference);
    }
    this.assertListed();
  }

  /** L'instant du retrait, ou `null` : la feuille vit. */
  get withdrawnAt(): Date | null {
    return this.withdrawnValue;
  }

  /** Les bacs de livraison vivants de la commande — ceux que la livraison doit libérer. */
  get liveBinIds(): readonly string[] {
    return this.contents.liveBinIds;
  }

  toSnapshot(): PackingSheetSnapshot {
    return {
      serviceDay: this.serviceDay,
      orderId: this.orderId,
      rank: this.rank,
      reference: this.reference,
      packed: this.packedValue,
      containers: this.containers,
      lines: this.linesValue,
      containerMode: this.containerMode,
      containerList: this.contents.containers,
      fulfillmentMethod: this.fulfillmentMethod,
      shortfallReportedAt: this.shortfallValue,
      shortfallAuthorizedAt: this.authorizedValue,
      withdrawnAt: this.withdrawnValue,
      trackingLevel: this.fixedLevel,
      handedOverAt: this.handedOverValue,
    };
  }

  // ── La colonne Contenants (K2b) ────────────────────────────────────────────

  /**
   * Un contenant de plus est-il permis ? Demandé AVANT qu'un bac ne naisse
   * chez la livraison.
   *
   * @throws {PackedOrderSealedError} @throws {ContainersCountedError}
   * @throws {ContainerCeilingReachedError}
   */
  assertCanOpenContainer(): void {
    this.assertNotWithdrawn();
    this.assertListedAndOpen();
    if (this.contents.liveCount >= MAX_CONTAINERS_PER_ORDER) {
      throw new ContainerCeilingReachedError(this.reference, MAX_CONTAINERS_PER_ORDER);
    }
  }

  /**
   * « Proposer » est-il permis ? Une commande ouverte, `listed`, sans aucun
   * contenant vivant (suite de K2b, plan §7).
   *
   * @throws {PackedOrderSealedError} @throws {ContainersCountedError}
   * @throws {ProposalOverContainersError}
   */
  assertCanApplyProposal(): void {
    this.assertNotWithdrawn();
    this.assertListedAndOpen();
    if (this.contents.liveCount > 0) {
      throw new ProposalOverContainersError(this.reference);
    }
  }

  /** Un contenant de plus — un bac déjà déclaré par la livraison, ou un sac. */
  openContainer(container: PackingContainerState): void {
    this.assertNotWithdrawn();
    this.assertCanOpenContainer();
    if (container.nature === "bag" && this.fulfillmentMethod === "delivery") {
      throw new BagOnDeliveryError(this.reference);
    }
    this.contents.add(container);
  }

  /** Le contenant vivant, avant un geste qui doit d'abord passer ailleurs (le bac). */
  liveContainer(containerId: string): PackingContainerState {
    this.assertNotWithdrawn();
    this.assertListedAndOpen();
    return this.contents.live(containerId);
  }

  /**
   * Répartit des pièces d'une ligne dans un contenant ; la ligne est au bac,
   * signée par ce geste, quand toute sa quantité est répartie.
   *
   * @returns les pièces que ce geste PREND à la réserve.
   */
  allocate(containerId: string, sku: string, quantity: number, mark: SheetMark): number {
    this.assertNotWithdrawn();
    const line = this.listedLine(sku);
    const pieces = this.contents.allocate(containerId, line, quantity);
    this.markByAllocation(line, { ...mark, initials: "" });
    return pieces;
  }

  /** @returns les pièces que ce retrait d'un contenant REND à la réserve. */
  withdraw(containerId: string, sku: string, quantity: number): number {
    this.assertNotWithdrawn();
    const line = this.listedLine(sku);
    const pieces = this.contents.withdraw(containerId, line, quantity);
    this.markByAllocation(line, null);
    return pieces;
  }

  /** @returns les pièces déplacées — la réserve et l'état « au bac » de la ligne n'en bougent pas. */
  move(fromId: string, toId: string, sku: string, quantity: number): number {
    this.assertNotWithdrawn();
    return this.contents.move(fromId, toId, this.listedLine(sku), quantity);
  }

  /** Annule un contenant ; ses lignes restent, ignorées. @returns ce qui retourne à la réserve. */
  voidContainer(containerId: string, mark: ContainerMark): readonly ContainerLine[] {
    this.assertNotWithdrawn();
    this.assertListedAndOpen();
    const released = this.contents.void(containerId, mark);
    for (const line of this.linesValue.filter((due) => released.some((r) => r.sku === due.sku))) {
      this.markByAllocation(line, null);
    }
    return released;
  }

  private listedLine(sku: string): SheetLine {
    this.assertListedAndOpen();
    return this.lineToTouch(sku);
  }

  /** Une ligne `listed` est au bac ssi toute sa quantité est répartie. */
  private markByAllocation(line: SheetLine, mark: SheetLineMark | null): void {
    const complete = this.contents.allocatedOf(line.sku) >= line.quantity;
    const packed = complete ? (mark ?? line.packed) : null;
    this.replaceLine({ ...line, packed });
  }

  private assertAllAllocated(): void {
    const short = this.contents.unallocated(this.linesValue);
    if (short.length > 0) {
      throw new UnallocatedLinesError(
        this.reference,
        short.map((line) => `« ${line.productName} »`),
      );
    }
  }

  private assertListedAndOpen(): void {
    this.assertOpen();
    this.assertListed();
  }

  private assertListed(): void {
    if (this.containerMode !== "listed") {
      throw new ContainersCountedError(this.reference);
    }
  }

  private assertNotWithdrawn(): void {
    if (this.withdrawnValue !== null) {
      throw new PackingSheetWithdrawnError(this.reference);
    }
  }

  private assertNotHandedOver(): void {
    if (this.handedOverValue !== null) {
      throw new PackingSheetHandedOverError(this.reference);
    }
  }

  private assertOpen(): void {
    if (this.packedValue !== null) {
      throw new PackedOrderSealedError(this.reference);
    }
  }

  private replaceLine(next: SheetLine): void {
    this.linesValue = this.linesValue.map((line) => (line.sku === next.sku ? next : line));
  }
}
