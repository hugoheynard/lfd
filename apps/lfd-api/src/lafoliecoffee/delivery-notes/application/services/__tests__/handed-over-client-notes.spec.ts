import { FixedBrandLogo } from "../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { view } from "../../../../orders/application/handlers/__tests__/order-placed-mail-doubles.js";
import { OrderReader, type OwnedOrder } from "../../../../orders/domain/ports/order.reader.js";
import { AT_PLACEMENT } from "../../../../orders/domain/services/order-sheet.js";
import type { DeliveryNoteState } from "../../../domain/entities/delivery-note.js";
import { DeliveryNoteReader } from "../../../domain/ports/delivery-note.reader.js";
import {
  handedOverNote,
  plannedNote,
} from "../../../domain/services/__tests__/delivery-note-sheet.fixture.js";
import { FixedNoteDiscountParts } from "../../__tests__/departure-doubles.js";
import { DeliveryNoteDocuments } from "../delivery-note-documents.js";
import { HandedOverClientNotes } from "../handed-over-client-notes.js";

const OWNED: OwnedOrder = {
  view: view({ id: "ord_1", orderNumber: "ORD-1042", companyId: null }),
  companyId: null,
  placedByUserId: "user_buyer",
  stripePaymentIntentId: null,
  clientele: "public",
  entryOrigin: null,
  loyaltyVoucherId: null,
  billedCustomer: null,
  buyerPhone: null,
  revision: AT_PLACEMENT,
};

/** L'appelant donne la commande : la relire serait une lecture de trop. */
class UnreadOrders extends OrderReader {
  private refuse(): Promise<never> {
    return Promise.reject(new Error("la commande est déjà lue"));
  }
  findById() {
    return this.refuse();
  }
  listPersonal() {
    return this.refuse();
  }
  findAuthorByReference() {
    return this.refuse();
  }
  findForPacking() {
    return this.refuse();
  }
  listForProduction() {
    return this.refuse();
  }
}

class FixedNotes extends DeliveryNoteReader {
  constructor(private readonly notes: readonly DeliveryNoteState[]) {
    super();
  }

  listForOrder(): Promise<readonly DeliveryNoteState[]> {
    return Promise.resolve(this.notes);
  }
}

function readerOf(notes: readonly DeliveryNoteState[]): HandedOverClientNotes {
  return new HandedOverClientNotes(
    new DeliveryNoteDocuments(
      new UnreadOrders(),
      new FixedNotes(notes),
      new FixedBrandLogo(),
      new FixedNoteDiscountParts(),
    ),
  );
}

describe("HandedOverClientNotes", () => {
  it("rend les bons remis, chiffrés, sans relire la commande", async () => {
    const waiting = { ...plannedNote().toState(), id: "dn_2", number: "BL-2", rank: 2 };
    const notes = await readerOf([handedOverNote(), waiting]).notesOf(OWNED);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      audience: "client",
      number: handedOverNote().number,
      money: { totalCents: handedOverNote().terms?.totalCents },
    });
  });

  it("rien de remis : une liste vide", async () => {
    await expect(readerOf([plannedNote().toState()]).notesOf(OWNED)).resolves.toEqual([]);
  });
});
