import { InvoiceDocuments } from "../../../../../invoicing/channels/documents/invoice-documents.js";
import type { InvoiceDocument } from "../../../../../invoicing/channels/documents/index.js";
import { HeldAfterCommit } from "../../../../../platform/database/__tests__/held-after-commit.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { Names } from "../../../registration/application/__tests__/registration-doubles.js";
import {
  FOLIE_EVENT_PURCHASE_PAID,
  PurchasePaidPayloadError,
} from "../../../purchase/application/purchase-paid-fact.js";
import { TeamPurchaseNotFoundError } from "../../../purchase/domain/purchase-errors.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { PurchaseInvoiceStillRefusedError } from "../../domain/invoice-errors.js";
import { InvoicePaidPurchase } from "../invoice-paid-purchase.js";
import { InvoiceRendering } from "../invoice-rendering.js";
import {
  RetryPurchaseInvoiceCommand,
  RetryPurchaseInvoiceHandler,
} from "../retry-purchase-invoice.js";
import { invoiceScene } from "./invoice-scene.js";

class RenderedDocuments extends InvoiceDocuments {
  readonly rendered: string[] = [];
  ensureRendered(invoiceId: string): Promise<InvoiceDocument | null> {
    this.rendered.push(invoiceId);
    return Promise.resolve(null);
  }
}

async function world(companies: readonly string[] = ["arcs"]) {
  const scene = await invoiceScene(1);
  const documents = new RenderedDocuments();
  const afterCommit = new HeldAfterCommit();
  const work = new BackgroundWork();
  const rendering = new InvoiceRendering(documents, afterCommit, work);
  const subscriber = new InvoicePaidPurchase(scene.invoicing, rendering, scene.clock);
  const retry = new RetryPurchaseInvoiceHandler(
    new GuestDesk(new Scopes(companies), new Names(), scene.journal, new DirectUnitOfWork()),
    scene.purchaseRows,
    scene.invoicing,
    rendering,
    new DirectUnitOfWork(),
    scene.clock,
  );
  async function settle(): Promise<void> {
    await afterCommit.commit();
    await work.whenIdle();
  }
  const deliver = (payload: Readonly<Record<string, unknown>>) =>
    subscriber.handle({ eventId: "evt_1", type: FOLIE_EVENT_PURCHASE_PAID, payload });
  return { ...scene, documents, deliver, settle, retry };
}

describe("InvoicePaidPurchase — l'abonné du fait folie_event_purchase.paid", () => {
  it("émet la facture, puis rend son PDF après la validation seulement", async () => {
    const w = await world();

    await w.deliver({ purchaseId: w.purchaseId });
    expect(w.documents.rendered).toEqual([]);
    await w.settle();

    expect(w.pieces.inserted).toHaveLength(1);
    expect(w.documents.rendered).toEqual([w.pieces.inserted[0]?.id]);
  });

  it("refusée : le reçu passe, la commande attend dans « Factures à reprendre », aucun PDF", async () => {
    const w = await world();
    const purchase = w.purchases.rows.get(w.purchaseId);
    const selection = w.selections.rows.get(purchase?.selectionId ?? "");
    if (selection === undefined) throw new RangeError("sélection absente");
    w.selections.rows.set(selection.id, { ...selection, billing: null });

    await w.deliver({ purchaseId: w.purchaseId });
    await w.settle();

    expect(w.books.refusals.has(w.purchaseId)).toBe(true);
    expect(w.documents.rendered).toEqual([]);
  });

  it("un fait illisible remonte : le relais le garde", async () => {
    const w = await world();
    await expect(w.deliver({})).rejects.toBeInstanceOf(PurchasePaidPayloadError);
  });
});

describe("Reprendre la facture d'une commande", () => {
  it("encore refusée : le refus dit ce qui manque ; corrigée : la facture part", async () => {
    const w = await world();
    const purchase = w.purchases.rows.get(w.purchaseId);
    const selection = w.selections.rows.get(purchase?.selectionId ?? "");
    if (selection === undefined) throw new RangeError("sélection absente");
    w.selections.rows.set(selection.id, { ...selection, billing: null });

    await expect(
      w.retry.execute(new RetryPurchaseInvoiceCommand(w.purchaseId, "staff-1")),
    ).rejects.toBeInstanceOf(PurchaseInvoiceStillRefusedError);

    w.selections.rows.set(selection.id, selection);
    await w.retry.execute(new RetryPurchaseInvoiceCommand(w.purchaseId, "staff-1"));
    await w.settle();
    expect(w.pieces.inserted).toHaveLength(1);
    expect(w.documents.rendered).toHaveLength(1);
  });

  it("une commande d'une société hors du mur répond comme une commande inconnue", async () => {
    const w = await world(["isere"]);
    await expect(
      w.retry.execute(new RetryPurchaseInvoiceCommand(w.purchaseId, "staff-1")),
    ).rejects.toBeInstanceOf(TeamPurchaseNotFoundError);
  });
});
