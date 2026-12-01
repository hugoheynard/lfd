import { ExternalOrderNumberNotAcceptedError } from "../../../domain/errors/external-order-number-errors.js";
import { ExternalOrderNumberPolicy } from "../../../domain/ports/external-order-number-policy.js";
import { Order } from "../../../domain/entities/order.js";
import { takeExternalOrderNumber } from "../order-external-order-number.js";
import { draftFrom } from "../../../domain/entities/__tests__/priced-input.fixture.js";

/**
 * **La référence de commande à la passation** (§ 2), telle que les deux
 * portes la jugent : le réglage se lit sur la société QUI COMMANDE, et
 * seulement quand une référence est saisie.
 */

/** Les sociétés dont le réglage est coché ; chaque question retenue. */
class Policy extends ExternalOrderNumberPolicy {
  readonly asked: string[] = [];
  constructor(private readonly enabled: ReadonlySet<string>) {
    super();
  }
  acceptsFor(companyId: string): Promise<boolean> {
    this.asked.push(companyId);
    return Promise.resolve(this.enabled.has(companyId));
  }
}

function order(companyId: string | null): Order {
  const placed = Order.draft(
    draftFrom({
      companyId,
      billedCompanyId: companyId === null ? null : "co_principal",
      principal: null,
      placedByStaffId: null,
      buyerKind: "registered",
      agreed: {
        window: { value: null, source: "default" },
        contact: { value: null, source: "default" },
        signatureRequired: { value: false, source: "default" },
      },
      placedByUserId: "usr_1",
      fulfillment: {
        method: "pickup",
        deliveryZoneId: null,
        deliveryAddress: null,
        deliveryAddressId: null,
        pickupAddress: {
          label: "Labo",
          ligne1: "1 route",
          ligne2: "",
          codePostal: "73150",
          ville: "Val d'Isère",
          pays: "France",
          siteId: "site_labo",
        },
      },
      requestedDeliveryDate: new Date("2026-11-10T00:00:00.000Z"),
      note: "",
      catalogVersionId: null,
      lines: [
        {
          sku: "VIE-001",
          productName: "Croissant",
          unitPriceMillicents: 120_000,
          vatRate: 5.5,
          saleUnit: "piece",
          quantity: 2,
        },
      ],
      promotions: [],
      lateFee: null,
      voucher: null,
      salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
      locale: null,
    }),
  );
  placed.deferPayment();
  return placed;
}

describe("takeExternalOrderNumber", () => {
  it("le site coché : la référence passe, lue sur la société qui commande (pas son payeur)", async () => {
    const policy = new Policy(new Set(["site_a"]));
    const placed = order("site_a");

    await takeExternalOrderNumber(placed, "site_a", "PO-778", policy);

    expect(policy.asked).toEqual(["site_a"]);
    expect(placed.toPersistence().externalOrderNumber).toBe("PO-778");
  });

  it("le site voisin, décoché : refusée, même si son principal est coché", async () => {
    const policy = new Policy(new Set(["co_principal"]));

    await expect(
      takeExternalOrderNumber(order("site_b"), "site_b", "PO-778", policy),
    ).rejects.toThrow(ExternalOrderNumberNotAcceptedError);
  });

  it("sans référence saisie : le réglage n'est pas lu, la commande passe comme avant", async () => {
    const policy = new Policy(new Set());
    const placed = order("site_b");

    await takeExternalOrderNumber(placed, "site_b", "  ", policy);

    expect(policy.asked).toEqual([]);
    expect(placed.toPersistence().externalOrderNumber).toBeNull();
  });

  it("une commande personnelle n'a pas de réglage : une référence envoyée est refusée", async () => {
    const policy = new Policy(new Set(["site_a"]));

    await expect(takeExternalOrderNumber(order(null), null, "PO-778", policy)).rejects.toThrow(
      ExternalOrderNumberNotAcceptedError,
    );
    expect(policy.asked).toEqual([]);
  });
});
