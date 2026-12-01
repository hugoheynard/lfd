import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { OrderExternalOrderNumber } from "../../../domain/entities/order-external-order-number.js";
import {
  ExternalOrderNumberAlreadyInvoicedError,
  ExternalOrderNumberInPeriodQuoteError,
  ExternalOrderNumberNotAcceptedError,
} from "../../../domain/errors/external-order-number-errors.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  type ExternalNumberCorrectionAuthor,
  ORDER_EXTERNAL_NUMBER_CORRECTED,
} from "../../../domain/events/order-external-number-corrected.event.js";
import {
  AccountOrderEngagementReader,
  type AccountEngagement,
} from "../../../domain/ports/account-order-engagement.js";
import { ExternalOrderNumberPolicy } from "../../../domain/ports/external-order-number-policy.js";
import { ExternalOrderNumberWallReader } from "../../../domain/ports/external-order-number-wall.reader.js";
import {
  type ExternalOrderNumberWall,
  OrderExternalOrderNumberRepository,
} from "../../../domain/ports/order-external-order-number.repository.js";
import {
  QuotedOrdersReader,
  type QuotedOrder,
} from "../../../domain/ports/quoted-orders.reader.js";
import { ExternalOrderNumber } from "../../../domain/value-objects/external-order-number.js";
import { CorrectExternalOrderNumberCommand } from "../correct-external-order-number.command.js";
import { CorrectExternalOrderNumberHandler } from "../correct-external-order-number.handler.js";
import { RecordingDurable } from "./durable-doubles.js";

/**
 * Corriger la référence de commande du client (§ 3, § 3) — l'orchestration,
 * ports doublés à la main : le mur, le verrou, l'engagement et le devis relus
 * sous lui, le réglage, puis l'écriture et son fait ensemble.
 */

const ORDER_COMPANY = "co_chalet_a";

/** La ligne `orders` : sa société, sa référence rangée, et ce qui l'a touchée. */
class MemoryOrders extends OrderExternalOrderNumberRepository {
  stored: string | null = null;
  exists = true;
  readonly walls: ExternalOrderNumberWall[] = [];
  constructor(readonly log: string[]) {
    super();
  }
  lock(orderId: string, wall: ExternalOrderNumberWall): Promise<OrderExternalOrderNumber | null> {
    this.log.push("lock");
    this.walls.push(wall);
    // Le mur est dans la requête : une autre société ne verrouille rien.
    if (!this.exists || (wall.kind === "company" && wall.companyId !== ORDER_COMPANY)) {
      return Promise.resolve(null);
    }
    return Promise.resolve(
      OrderExternalOrderNumber.fromSnapshot({
        orderId,
        orderNumber: "ORD-1042",
        placedByUserId: "usr_buyer",
        companyId: ORDER_COMPANY,
        number: ExternalOrderNumber.stored(this.stored),
      }),
    );
  }
  save(order: OrderExternalOrderNumber): Promise<void> {
    this.log.push("save");
    const next = order.pendingNumber;
    if (next !== undefined) {
      this.stored = next?.value ?? null;
    }
    return Promise.resolve();
  }
}

/** Qui atteint quelle société : `usr_buyer` celle de la commande, `usr_other` une autre. */
class Walls extends ExternalOrderNumberWallReader {
  constructor(private readonly log: string[]) {
    super();
  }
  companyReachedBy(userId: string): Promise<string | null> {
    this.log.push("wall");
    return Promise.resolve(userId === "usr_buyer" ? ORDER_COMPANY : null);
  }
}

class Engagement extends AccountOrderEngagementReader {
  current: AccountEngagement = { kind: "free" };
  constructor(private readonly log: string[]) {
    super();
  }
  engagementOf(): Promise<AccountEngagement | null> {
    this.log.push("engagement");
    return Promise.resolve(this.current);
  }
}

class Quoted extends QuotedOrdersReader {
  current: QuotedOrder | null = null;
  constructor(private readonly log: string[]) {
    super();
  }
  awaitingQuoteOf(): Promise<QuotedOrder | null> {
    this.log.push("quote");
    return Promise.resolve(this.current);
  }
}

/** Le réglage de la société de la commande : coché par défaut. */
class Policy extends ExternalOrderNumberPolicy {
  enabled = true;
  readonly asked: string[] = [];
  acceptsFor(companyId: string): Promise<boolean> {
    this.asked.push(companyId);
    return Promise.resolve(this.enabled);
  }
}

const STAFF: ExternalNumberCorrectionAuthor = { kind: "staff", staffUserId: "staff_1" };
const BUYER: ExternalNumberCorrectionAuthor = { kind: "customer", userId: "usr_buyer" };
const STRANGER: ExternalNumberCorrectionAuthor = { kind: "customer", userId: "usr_other" };

function harness() {
  const log: string[] = [];
  const orders = new MemoryOrders(log);
  const engagement = new Engagement(log);
  const quoted = new Quoted(log);
  const policy = new Policy();
  const durable = new RecordingDurable();
  const handler = new CorrectExternalOrderNumberHandler(
    orders,
    new Walls(log),
    engagement,
    quoted,
    policy,
    durable,
    new FixedIdGenerator("xn"),
    new DirectUnitOfWork(),
  );
  const correct = (number: string | null, author = STAFF) =>
    handler.execute(new CorrectExternalOrderNumberCommand("o_1", author, number));
  return { log, orders, engagement, quoted, policy, durable, correct };
}

describe("CorrectExternalOrderNumberHandler — par l'équipe", () => {
  it("avant facturation : écrit la référence et son fait, sous le verrou de la ligne", async () => {
    const h = harness();

    await h.correct("PO-778");

    expect(h.log).toEqual(["lock", "engagement", "quote", "save"]);
    expect(h.orders.walls).toEqual([{ kind: "staff" }]);
    expect(h.orders.stored).toBe("PO-778");
    expect(h.policy.asked).toEqual([ORDER_COMPANY]);
    expect(h.durable.facts).toEqual([
      {
        type: ORDER_EXTERNAL_NUMBER_CORRECTED,
        key: `${ORDER_EXTERNAL_NUMBER_CORRECTED}:o_1:xn_000001`,
        payload: {
          correctionId: "xn_000001",
          orderId: "o_1",
          orderNumber: "ORD-1042",
          placedByUserId: "usr_buyer",
          author: { kind: "staff", staffUserId: "staff_1" },
          before: null,
          after: "PO-778",
        },
      },
    ]);
  });

  it("rejouée avec la même valeur : rien n'est réécrit, rien n'est journalisé", async () => {
    const h = harness();
    await h.correct("PO-778");

    await h.correct("PO-778");

    expect(h.log.filter((step) => step === "save")).toHaveLength(1);
    expect(h.durable.facts).toHaveLength(1);
  });

  it("le réglage décoché : poser est refusé, effacer reste permis", async () => {
    const h = harness();
    h.orders.stored = "PO-777";
    h.policy.enabled = false;

    await expect(h.correct("PO-778")).rejects.toThrow(ExternalOrderNumberNotAcceptedError);
    expect(h.orders.stored).toBe("PO-777");

    await h.correct(null);
    expect(h.orders.stored).toBeNull();
    expect(h.durable.facts[0]?.payload).toMatchObject({ before: "PO-777", after: null });
  });

  /**
   * La course avec l'émission : elle a pris le verrou la première et facturé ;
   * la correction, qui attendait ce verrou, relit une commande facturée et
   * refuse — sans rien écrire.
   */
  it("après facturation (l'émission a gagné le verrou) : refusée, rien écrit", async () => {
    const h = harness();
    h.engagement.current = {
      kind: "invoiced",
      invoiceNumber: "FA-LFD-2026-000012",
      issuedOn: "2026-10-31",
    };

    await expect(h.correct("PO-778")).rejects.toThrow(ExternalOrderNumberAlreadyInvoicedError);
    expect(h.log).toEqual(["lock", "engagement", "quote"]);
    expect(h.orders.stored).toBeNull();
    expect(h.durable.facts).toEqual([]);
  });

  it("dans un devis de période en attente : refusée, rien écrit", async () => {
    const h = harness();
    h.quoted.current = { quoteId: "pq_1", quoteNumber: "D-20261031-1" };

    await expect(h.correct("PO-778")).rejects.toThrow(ExternalOrderNumberInPeriodQuoteError);
    expect(h.durable.facts).toEqual([]);
  });

  it("une commande inconnue : 404", async () => {
    const h = harness();
    h.orders.exists = false;

    await expect(h.correct("PO-778")).rejects.toThrow(OrderNotFoundError);
  });
});

describe("CorrectExternalOrderNumberHandler — par le client (§ 3)", () => {
  it("un membre de la société : le verrou porte sa société, le fait le nomme", async () => {
    const h = harness();

    await h.correct("PO-778", BUYER);

    expect(h.log).toEqual(["wall", "lock", "engagement", "quote", "save"]);
    expect(h.orders.walls).toEqual([{ kind: "company", companyId: ORDER_COMPANY }]);
    expect(h.durable.facts[0]?.payload).toMatchObject({
      author: { kind: "customer", userId: "usr_buyer" },
      after: "PO-778",
    });
  });

  it("hors de son mur : 404 avant tout verrou, rien écrit", async () => {
    const h = harness();

    await expect(h.correct("PO-778", STRANGER)).rejects.toThrow(OrderNotFoundError);
    expect(h.log).toEqual(["wall"]);
    expect(h.durable.facts).toEqual([]);
  });

  it("les règles de l'équipe s'appliquent : facturée, refusée", async () => {
    const h = harness();
    h.engagement.current = { kind: "written_off" };

    await expect(h.correct(null, BUYER)).rejects.toThrow(ExternalOrderNumberAlreadyInvoicedError);
  });
});
