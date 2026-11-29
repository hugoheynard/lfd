import { BrandLogoSource } from "../../../../../platform/brand/brand-logo.source.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { view } from "../../../../orders/application/handlers/__tests__/order-placed-mail-doubles.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderReader, type OwnedOrder } from "../../../../orders/domain/ports/order.reader.js";
import { AT_PLACEMENT } from "../../../../orders/domain/services/order-sheet.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { DeliveryNote, type DeliveryNoteState } from "../../../domain/entities/delivery-note.js";
import { DeliveryNoteReader } from "../../../domain/ports/delivery-note.reader.js";
import type { DeliveryNoteVersionRecord } from "../../../domain/ports/delivery-note-version.writer.js";
import {
  BREAD,
  CROISSANT,
  PLANNED_AT,
  VAT_SHARES,
} from "../../../domain/services/__tests__/delivery-note-sheet.fixture.js";
import { ORDER_TERMS } from "../../../domain/value-objects/__tests__/delivery-note-terms.fixture.js";
import { FixedNoteDiscountParts } from "../../__tests__/departure-doubles.js";
import { RecordingVersionWriter } from "../../__tests__/delivery-note-version-doubles.js";
import { DeliveryNoteDocuments } from "../delivery-note-documents.js";
import { DeliveryNoteVersionRecorder } from "../delivery-note-version-recorder.js";

/**
 * **Le composeur par lot** : l'arrêt du plan fige les bons de toutes ses
 * commandes dans une transaction ; le lot doit rendre le papier même qu'un bon
 * composé seul, en une lecture par source. Instant fixe, jamais comparé à l'horloge.
 */
const NOW = new Date(3_600_000);

function ownedOf(id: string, orderNumber: string): OwnedOrder {
  return {
    view: view({ id, orderNumber, companyId: "co_1" }),
    companyId: "co_1",
    placedByUserId: "user_buyer",
    stripePaymentIntentId: null,
    clientele: "pro",
    entryOrigin: null,
    loyaltyVoucherId: null,
    billedCustomer: null,
    buyerPhone: null,
    revision: AT_PLACEMENT,
  };
}

/** Les commandes par identifiant ; compte les lectures, une à une et par lot. */
class CountingOrders extends OrderReader {
  single = 0;
  batches = 0;

  constructor(private readonly byId: ReadonlyMap<string, OwnedOrder>) {
    super();
  }

  override findById(orderId: string): Promise<OwnedOrder | null> {
    this.single += 1;
    return Promise.resolve(this.byId.get(orderId) ?? null);
  }

  override findManyById(orderIds: readonly string[]): Promise<ReadonlyMap<string, OwnedOrder>> {
    this.batches += 1;
    return Promise.resolve(new Map([...this.byId].filter(([id]) => orderIds.includes(id))));
  }

  override listPersonal() {
    return Promise.reject(new Error("non utilisé"));
  }
  override findAuthorByReference() {
    return Promise.reject(new Error("non utilisé"));
  }
  override findForPacking() {
    return Promise.reject(new Error("non utilisé"));
  }
  override listForProduction() {
    return Promise.reject(new Error("non utilisé"));
  }
}

/** Les BL, filtrés par commande ; compte les lectures par lot. */
class CountingNotes extends DeliveryNoteReader {
  batches = 0;

  constructor(private readonly notes: readonly DeliveryNoteState[]) {
    super();
  }

  listForOrder(orderId: string): Promise<readonly DeliveryNoteState[]> {
    return Promise.resolve(this.notes.filter((note) => note.orderId === orderId));
  }

  override listForOrders(orderIds: readonly string[]): Promise<readonly DeliveryNoteState[]> {
    this.batches += 1;
    return Promise.resolve(this.notes.filter((note) => orderIds.includes(note.orderId)));
  }
}

/** Le writer qui garde, et compte ses lots. */
class CountingWriter extends RecordingVersionWriter {
  batches = 0;

  override recordMany(versions: readonly DeliveryNoteVersionRecord[]): Promise<void> {
    this.batches += 1;
    return super.recordMany(versions);
  }
}

class FixedLogo extends BrandLogoSource {
  load() {
    return Promise.resolve(ART.logo);
  }
}

function noteOf(id: string, orderId: string, orderNumber: string, lines = [BREAD]) {
  return DeliveryNote.planFromOrder(
    id,
    { orderId, orderNumber, lines, terms: { ...ORDER_TERMS, vatShares: VAT_SHARES } },
    PLANNED_AT,
  ).toState();
}

const ORDERS = [
  ["ord_1", "ORD-1042"],
  ["ord_2", "ORD-1043"],
  ["ord_3", "ORD-1044"],
] as const;

function scene() {
  const orders = new CountingOrders(new Map(ORDERS.map(([id, n]) => [id, ownedOf(id, n)])));
  const states = [
    noteOf("dn_1", "ord_1", "ORD-1042"),
    noteOf("dn_2", "ord_2", "ORD-1043", [BREAD, CROISSANT]),
    noteOf("dn_3", "ord_3", "ORD-1044", [CROISSANT]),
  ];
  const notes = new CountingNotes(states);
  const documents = new DeliveryNoteDocuments(
    orders,
    notes,
    new FixedLogo(),
    new FixedNoteDiscountParts(),
  );
  return { orders, notes, documents, states };
}

describe("DeliveryNoteDocuments.clientNotes — le composeur par lot", () => {
  it("compose chaque bon exactement comme clientNote, dans l'ordre demandé", async () => {
    const { documents, states } = scene();
    const refs = states.map((state) => ({ orderId: state.orderId, number: state.number }));

    const batch = await documents.clientNotes(refs);

    const one = [];
    for (const ref of refs) {
      one.push(await documents.clientNote(ref.orderId, ref.number));
    }
    expect(batch).toEqual(one);
    expect(batch.map((rendered) => rendered.note.number)).toEqual([
      "BL-1042-1",
      "BL-1043-1",
      "BL-1044-1",
    ]);
  });

  it("une lecture des commandes et une des bons pour tout le lot, aucune une à une", async () => {
    const { orders, notes, documents, states } = scene();

    await documents.clientNotes(states.map((s) => ({ orderId: s.orderId, number: s.number })));

    expect({ batches: orders.batches, single: orders.single, notes: notes.batches }).toEqual({
      batches: 1,
      single: 0,
      notes: 1,
    });
  });

  it("une commande absente du lot refuse tout le lot", async () => {
    const { documents } = scene();

    await expect(
      documents.clientNotes([
        { orderId: "ord_1", number: "BL-1042-1" },
        { orderId: "ord_9", number: "BL-9-1" },
      ]),
    ).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it("le gardien range le lot en un seul appel au writer, chaque version sous sa cause", async () => {
    const { documents, states } = scene();
    const writer = new CountingWriter();
    const keeper = new DeliveryNoteVersionRecorder(documents, writer, new FixedClock(NOW));

    await keeper.keepMany(
      states.map((s) => ({
        note: { id: s.id, orderId: s.orderId, number: s.number },
        contentVersion: 1,
        cause: "born" as const,
      })),
    );

    expect(writer.batches).toBe(1);
    expect(writer.recorded.map((v) => [v.noteId, v.cause, v.recordedAt])).toEqual([
      ["dn_1", "born", NOW],
      ["dn_2", "born", NOW],
      ["dn_3", "born", NOW],
    ]);
    expect(writer.recorded[1]?.rendered).toEqual(await documents.clientNote("ord_2", "BL-1043-1"));
  });
});
