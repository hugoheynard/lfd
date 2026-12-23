import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { FixedBrandLogo } from "../../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { OrderNotFoundError } from "../../../../../orders/domain/errors/order-errors.js";
import { OrderAccessReader } from "../../../../../orders/domain/ports/order-access.reader.js";
import type { OrderRole } from "../../../../../orders/domain/ports/order-guard.reader.js";
import type { OwnedOrder } from "../../../../../orders/domain/ports/order.reader.js";
import type { RetailSale } from "../../../domain/entities/retail-sale.js";
import { RetailReceiptWithoutSaleError } from "../../../domain/errors/retail-receipt-errors.js";
import { ClientRetailSaleReader } from "../../../domain/ports/client-retail-sale.reader.js";
import type { RetailOrder } from "../../../domain/services/retail-order.js";
import { sale } from "../../../domain/services/__tests__/retail-receipt.fixture.js";
import {
  OneOrder,
  ownedRetailOrder,
  receiptDocuments,
} from "../../__tests__/retail-receipt-doubles.js";
import {
  InMemoryRetailSales,
  retailOrder,
  StubRetailOrders,
} from "../../__tests__/retail-sale-doubles.js";
import { GetAdminRetailReceiptPdfHandler } from "../get-admin-retail-receipt-pdf.handler.js";
import { GetAdminRetailReceiptPdfQuery } from "../get-admin-retail-receipt-pdf.query.js";
import { GetMyRetailReceiptPdfHandler } from "../get-my-retail-receipt-pdf.handler.js";
import { GetMyRetailReceiptPdfQuery } from "../get-my-retail-receipt-pdf.query.js";
import { GetRetailReceiptSpecimenHandler } from "../get-retail-receipt-specimen.handler.js";

/** La vente de `usr_1`, murée comme la requête l'est. */
class WalledSales extends ClientRetailSaleReader {
  constructor(private readonly recorded: RetailSale | null) {
    super();
  }

  saleOf(_orderId: string, userId: string): Promise<RetailSale | null> {
    return Promise.resolve(userId === "usr_1" ? this.recorded : null);
  }
}

class FixedRole extends OrderAccessReader {
  constructor(private readonly role: OrderRole | null) {
    super();
  }

  accessToOrder(): Promise<OrderRole | null> {
    return Promise.resolve(this.role);
  }
}

function clientHandler(
  recorded: RetailSale | null,
  owned: OwnedOrder | null = ownedRetailOrder(),
  role: OrderRole | null = null,
) {
  const orders = new OneOrder(owned);
  const handler = new GetMyRetailReceiptPdfHandler(
    new WalledSales(recorded),
    orders,
    new FixedRole(role),
    receiptDocuments(),
  );
  return { handler, orders };
}

const mine = new GetMyRetailReceiptPdfQuery("usr_1", "ord_1");

describe("GetMyRetailReceiptPdfHandler", () => {
  it("sert son reçu à qui a passé la commande", async () => {
    const pdf = await clientHandler(sale()).handler.execute(mine);
    expect(pdf.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("le même 404 pour la commande d'un autre et pour une vente absente, sans lire la commande", async () => {
    const other = clientHandler(sale());
    const absent = clientHandler(null);
    const refusals = await Promise.all([
      other.handler
        .execute(new GetMyRetailReceiptPdfQuery("usr_2", "ord_1"))
        .catch((error: unknown) => error),
      absent.handler.execute(mine).catch((error: unknown) => error),
    ]);
    expect(refusals).toEqual([new OrderNotFoundError("ord_1"), new OrderNotFoundError("ord_1")]);
    expect([other.orders.reads, absent.orders.reads]).toEqual([0, 0]);
  });

  it("rattachée ensuite à une société : la garde des routes voisines s'applique aussi", async () => {
    const attached = ownedRetailOrder({ companyId: "cmp_1" });
    await expect(
      clientHandler(sale(), attached, null).handler.execute(mine),
    ).rejects.toBeInstanceOf(OrderNotFoundError);
    await expect(
      clientHandler(sale(), attached, "orders").handler.execute(mine),
    ).resolves.toBeDefined();
  });
});

async function adminHandler(recorded: RetailSale | null, order: RetailOrder | null) {
  const sales = new InMemoryRetailSales();
  if (recorded !== null) {
    await sales.save(recorded);
  }
  return new GetAdminRetailReceiptPdfHandler(
    sales,
    new OneOrder(ownedRetailOrder()),
    new StubRetailOrders(order),
    receiptDocuments(),
  );
}

describe("GetAdminRetailReceiptPdfHandler", () => {
  const query = new GetAdminRetailReceiptPdfQuery("ord_1");

  it("sert le reçu à l'équipe", async () => {
    const pdf = await (await adminHandler(sale(), retailOrder())).execute(query);
    expect(pdf.fileName).toMatch(/recu\.pdf$/u);
  });

  it.each([
    ["d'un pro", retailOrder({ clientele: "pro" }), /pas celle d'un particulier/u],
    ["pas encore soldée", retailOrder({ billing: null }), /s'enregistrera à la remise/u],
    ["payée et livrée", retailOrder(), /Ventes aux particuliers.*Récap des factures/u],
  ] as const)("sans vente, une commande %s : le 404 dit pourquoi", async (_, order, why) => {
    const refusal = (await adminHandler(null, order)).execute(query);
    await expect(refusal).rejects.toBeInstanceOf(RetailReceiptWithoutSaleError);
    await expect(refusal).rejects.toThrow(why);
  });

  it("une commande inconnue reste une commande introuvable", async () => {
    await expect((await adminHandler(null, null)).execute(query)).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });
});

describe("GetRetailReceiptSpecimenHandler", () => {
  it("rend un exemple nommé comme tel", async () => {
    const handler = new GetRetailReceiptSpecimenHandler(
      new FixedClock(new Date(0)),
      new FixedBrandLogo(),
    );
    const pdf = await handler.execute();
    expect(pdf.fileName).toBe("exemple-recu.pdf");
    expect(pdf.bytes.length).toBeGreaterThan(1_000);
  });
});
