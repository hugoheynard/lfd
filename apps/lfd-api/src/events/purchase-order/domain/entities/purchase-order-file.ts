import type { EventGesture } from "../../../event/domain/entities/event-order-book.js";
import {
  PurchaseOrderAddressErasedError,
  PurchaseOrderIncompleteLinesError,
  PurchaseOrderNotFoundError,
  PurchaseOrderOrganizerMissingError,
  PurchaseOrderOutdatedError,
  PurchaseOrderReplacedError,
  PurchaseOrderTimeMissingError,
  PurchaseOrderUnchangedError,
  PurchaseOrderWithoutLinesError,
} from "../errors/purchase-order-errors.js";
import { purchaseOrderChanges } from "../services/purchase-order-changes.js";
import { purchaseOrderDraft, type PurchaseOrderSource } from "../services/purchase-order-draft.js";
import type { PurchaseOrderContent } from "../value-objects/purchase-order-content.js";
import { PurchaseOrder, type PurchaseOrderState } from "./purchase-order.js";

/** Ce qu'une émission demande. */
export interface PurchaseOrderIssue {
  readonly id: string;
  /** Pris pour la première version seulement : les suivantes gardent le leur. */
  readonly newNumber: string;
  readonly source: PurchaseOrderSource;
  readonly linesRevision: number;
  /** La révision que l'écran montrait. */
  readonly expectedLinesRevision: number;
}

/**
 * **Les bons d'un fournisseur pour une commande de l'événement** : toutes ses
 * versions, dont une au plus est en vigueur. Une version de plus referme la
 * précédente ; aucune ne se modifie.
 */
export class PurchaseOrderFile {
  private readonly closedNow = new Set<PurchaseOrder>();
  private issuedNow: PurchaseOrder | null = null;

  private constructor(
    readonly orderId: string,
    readonly supplierId: string,
    private readonly versions: PurchaseOrder[],
  ) {}

  static rehydrate(
    orderId: string,
    supplierId: string,
    states: readonly PurchaseOrderState[],
  ): PurchaseOrderFile {
    const ordered = [...states].sort((a, b) => a.version - b.version);
    return new PurchaseOrderFile(
      orderId,
      supplierId,
      ordered.map((state) => PurchaseOrder.rehydrate(state)),
    );
  }

  /** Celui de toutes ses versions ; `null` tant qu'aucune n'est partie. */
  get number(): string | null {
    return this.versions[0]?.snapshot.number ?? null;
  }

  get inForce(): PurchaseOrder | null {
    return this.versions.find((version) => version.isInForce) ?? null;
  }

  /** Les versions refermées depuis le chargement. */
  get closed(): readonly PurchaseOrder[] {
    return [...this.closedNow];
  }

  /** La version émise depuis le chargement. */
  get issued(): PurchaseOrder | null {
    return this.issuedNow;
  }

  /**
   * Émet le bon, ou sa version suivante. Tout est jugé avant que rien ne change.
   *
   * @throws {PurchaseOrderOutdatedError} les lignes ont changé depuis la lecture.
   * @throws {PurchaseOrderWithoutLinesError} ce fournisseur n'a aucune ligne.
   * @throws {PurchaseOrderIncompleteLinesError} une de ses lignes est à compléter.
   * @throws {PurchaseOrderTimeMissingError} l'heure de remise manque.
   * @throws {PurchaseOrderAddressErasedError} l'adresse à livrer a été effacée.
   * @throws {PurchaseOrderOrganizerMissingError} personne n'organise l'événement.
   * @throws {PurchaseOrderUnchangedError} le bon en vigueur dit déjà la même chose.
   */
  issue(request: PurchaseOrderIssue, gesture: EventGesture): void {
    if (request.expectedLinesRevision !== request.linesRevision) {
      throw new PurchaseOrderOutdatedError(request.source.order.name);
    }
    const { recipient, content } = purchaseOrderDraft(request.source);
    const issuable = this.issuable(request.source, content.time);
    const inForce = this.inForce;
    if (inForce !== null) {
      const { number, version } = inForce.snapshot;
      if (purchaseOrderChanges(inForce.snapshot, { recipient, content }).length === 0) {
        throw new PurchaseOrderUnchangedError(number, version);
      }
      inForce.close("replaced", gesture.by, gesture.at);
      this.closedNow.add(inForce);
    }
    const frozen: PurchaseOrderContent = { ...content, time: issuable };
    const next = PurchaseOrder.rehydrate({
      id: request.id,
      orderId: this.orderId,
      supplierId: this.supplierId,
      number: this.number ?? request.newNumber,
      version: (this.versions.at(-1)?.snapshot.version ?? 0) + 1,
      status: "issued",
      content: frozen,
      recipient,
      issuedBy: gesture.by,
      issuedAt: gesture.at,
      closedBy: null,
      closedAt: null,
    });
    this.versions.push(next);
    this.issuedNow = next;
  }

  /**
   * Annuler un bon déjà annulé ne change rien.
   *
   * @throws {PurchaseOrderNotFoundError} il n'est pas de ce dossier.
   * @throws {PurchaseOrderReplacedError} une version plus récente l'a remplacé.
   */
  cancel(id: string, gesture: EventGesture): void {
    const version = this.versions.find(({ snapshot }) => snapshot.id === id);
    if (version === undefined) {
      throw new PurchaseOrderNotFoundError(id);
    }
    const { status, number, version: rank } = version.snapshot;
    if (status === "replaced") {
      const latest = this.versions.at(-1)?.snapshot.version ?? rank;
      throw new PurchaseOrderReplacedError(number, rank, latest);
    }
    if (version.isInForce) {
      version.close("cancelled", gesture.by, gesture.at);
      this.closedNow.add(version);
    }
  }

  /** Juge ce qui manque, et rend l'heure de remise. */
  private issuable(source: PurchaseOrderSource, time: string | null): string {
    const { order, supplier } = source;
    const lines = source.lines.filter(({ supplierId }) => supplierId === supplier.id);
    if (lines.length === 0) {
      throw new PurchaseOrderWithoutLinesError(supplier.name, order.name);
    }
    const incomplete = lines.filter((line) => line.incomplete).map(({ label }) => label);
    if (incomplete.length > 0) {
      throw new PurchaseOrderIncompleteLinesError(supplier.name, incomplete);
    }
    if (time === null) {
      throw new PurchaseOrderTimeMissingError(order.name);
    }
    if (order.fulfillment.method === "delivery" && order.fulfillment.address === null) {
      throw new PurchaseOrderAddressErasedError(order.name);
    }
    if (source.organizerName === null) {
      throw new PurchaseOrderOrganizerMissingError(source.eventName);
    }
    return time;
  }
}
