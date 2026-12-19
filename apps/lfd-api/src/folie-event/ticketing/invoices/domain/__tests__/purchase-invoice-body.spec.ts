import { PurchaseInvoiceBodyError, purchaseInvoiceBody } from "../purchase-invoice-body.js";
import { purchaseInvoiceBuyer } from "../purchase-invoice-buyer.js";

const ticket = (priceCents: number, vatRatePercent: number | null = 5.5, label = "Entrée") => ({
  label,
  priceCents,
  vatRatePercent,
});

describe("purchaseInvoiceBody — le TTC encaissé fait foi (plan-e5 § 12.5)", () => {
  it("une ligne par billet payant ; la ventilation retombe exactement sur l'encaissé", () => {
    const body = purchaseInvoiceBody([ticket(1500), ticket(1500), ticket(0, null)], 3000);

    expect(body.lines).toHaveLength(2);
    expect(body.vat.totalCents).toBe(3000);
    expect(body.lines.reduce((sum, line) => sum + line.amountCents, 0)).toBe(
      body.vat.taxableBaseCents,
    );
  });

  it("deux taux : chacun sa catégorie, et le total reste l'encaissé", () => {
    const body = purchaseInvoiceBody([ticket(1999, 5.5), ticket(2500, 20)], 4499);

    expect(body.vat.categories.map(({ rate }) => rate)).toEqual([5.5, 20]);
    expect(body.vat.totalCents).toBe(4499);
  });

  it("des prix qui ne tombent pas juste : le hors-taxe déduit est ajusté d'un centime s'il le faut", () => {
    for (const price of [1, 7, 1001, 1333, 1999, 2999]) {
      expect(purchaseInvoiceBody([ticket(price, 20)], price).vat.totalCents).toBe(price);
    }
  });

  it("un TTC qu'aucun hors-taxe ne rejoint est refusé, nommé, plutôt qu'arrondi en silence", () => {
    // À 20 % : 82 c HT font 98 c, 83 c en font 100 — 99 c n'a pas de hors-taxe.
    expect(() => purchaseInvoiceBody([ticket(99, 20)], 99)).toThrow(/règle d'arrondi/u);
  });

  it("refuse des billets qui ne font pas l'encaissé, un billet payant sans taux", () => {
    expect(() => purchaseInvoiceBody([ticket(1500)], 1400)).toThrow(PurchaseInvoiceBodyError);
    expect(() => purchaseInvoiceBody([ticket(1500, null)], 1500)).toThrow(/sans taux de TVA/u);
    expect(() => purchaseInvoiceBody([ticket(0, null)], 0)).toThrow(PurchaseInvoiceBodyError);
  });
});

describe("purchaseInvoiceBuyer — à son nom, ou à celui de sa société", () => {
  const address = {
    line1: "3 rue des Arcs",
    line2: null,
    postalCode: "73700",
    city: "Bourg-Saint-Maurice",
    countryCode: "FR",
  };

  it("un particulier : one_off_person, la commande pour payeur opaque", () => {
    const { kind, buyer } = purchaseInvoiceBuyer("p1", "Ana Lopez", {
      ...address,
      companyName: null,
      siren: null,
      vatNumber: null,
    });

    expect(kind).toBe("one_off_person");
    expect(buyer).toMatchObject({ companyId: "p1", name: "Ana Lopez", siren: "" });
  });

  it("une société : one_off_business, à sa raison sociale, son SIREN et sa TVA", () => {
    const { kind, buyer } = purchaseInvoiceBuyer("p1", "Ana Lopez", {
      ...address,
      companyName: "Les Chalets SAS",
      siren: "552100554",
      vatNumber: "FR40303265045",
    });

    expect(kind).toBe("one_off_business");
    expect(buyer).toMatchObject({ name: "Les Chalets SAS", siren: "552100554" });
  });
});
