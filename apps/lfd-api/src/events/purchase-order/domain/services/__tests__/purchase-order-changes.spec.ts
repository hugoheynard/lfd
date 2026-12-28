import { AT, day, LATER } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import { ADDRESS } from "../../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import { heldLine, source } from "../../entities/__tests__/purchase-order-fixtures.js";
import { purchaseOrderChanges } from "../purchase-order-changes.js";
import { purchaseOrderDraft, type PurchaseOrderSource } from "../purchase-order-draft.js";

const between = (before: PurchaseOrderSource, after: PurchaseOrderSource) =>
  purchaseOrderChanges(purchaseOrderDraft(before), purchaseOrderDraft(after));

const lines = (...held: ReturnType<typeof heldLine>[]) => source({ lines: held });
const order = (over: Partial<PurchaseOrderSource["order"]>) =>
  source({ order: { ...source().order, ...over } });

describe("les écarts entre deux bons", () => {
  it("rien quand rien ne change, ni quand seul l'ordre des lignes change", () => {
    const other = heldLine({ id: "l2", label: "Boules" });
    expect(between(source(), source())).toEqual([]);
    expect(between(lines(heldLine(), other), lines(other, heldLine()))).toEqual([]);
  });

  it("rapproche une ligne renommée, et dit son libellé et sa quantité", () => {
    expect(
      between(lines(heldLine({ label: "Pizzas" })), lines(heldLine({ quantity: 80 }))),
    ).toEqual([
      { kind: "changed", label: "Libellé", from: "Pizzas", to: "Mini pizzas" },
      { kind: "changed", label: "Mini pizzas", from: "4 pièces", to: "80 pièces" },
    ]);
  });

  it("dit un poids lisible, une précision, une rubrique et un produit", () => {
    const item = { kind: "article", sku: "TOM-1", saleUnit: "weight" } as const;
    const before = heldLine({ label: "Tomme", item, quantity: 500 });
    const after = {
      ...before,
      item: { ...item, sku: "TOM-2" },
      quantity: 1500,
      note: "en dés",
      section: null,
    };
    expect(between(lines(before), lines(after))).toEqual([
      { kind: "changed", label: "Tomme", from: "500 g", to: "1,5 kg" },
      { kind: "changed", label: "Tomme — précision", from: null, to: "en dés" },
      { kind: "changed", label: "Tomme — rubrique", from: "Buffet", to: null },
      { kind: "changed", label: "Tomme — produit", from: "TOM-1", to: "TOM-2" },
    ]);
  });

  it("une ligne passée à un autre fournisseur est retirée d'ici, une neuve est ajoutée", () => {
    const elsewhere = heldLine({ supplierId: "atelier" });
    const added = heldLine({ id: "l2", label: "Boules", quantity: 1 });
    expect(between(source(), lines(elsewhere, added))).toEqual([
      { kind: "added", label: "Boules", from: null, to: "1 pièce" },
      { kind: "removed", label: "Mini pizzas", from: "4 pièces", to: null },
    ]);
  });

  it("dit le jour en toutes lettres, l'heure, le lieu et les noms", () => {
    const after = {
      ...order({
        name: "Dîner",
        day: day("2027-01-01"),
        time: null,
        fulfillment: { method: "pickup", pickupAddressId: "pk_1", pickupName: "Labo" },
      }),
      eventName: "Nouvel an",
      supplier: { id: "cuisine", name: "Grande cuisine" },
    };
    expect(between(source(), after)).toEqual([
      { kind: "changed", label: "Événement", from: "Réveillon", to: "Nouvel an" },
      { kind: "changed", label: "Commande", from: "Buffet", to: "Dîner" },
      { kind: "changed", label: "Fournisseur", from: "Cuisine", to: "Grande cuisine" },
      {
        kind: "changed",
        label: "Jour",
        from: "jeudi 31 décembre 2026",
        to: "vendredi 1 janvier 2027",
      },
      { kind: "changed", label: "Heure de remise", from: "17:30", to: null },
      { kind: "changed", label: "Lieu", from: "Livraison", to: "Retrait : Labo" },
    ]);
  });

  it("🔴 dit que l'adresse ou la personne change, sans jamais les répéter", () => {
    const moved = {
      ...order({
        fulfillment: { method: "delivery", address: { ...ADDRESS, ligne1: "3 rue Neuve" } },
      }),
      contact: { name: "M. Blanc", phone: null },
    };
    expect(between(source(), moved)).toEqual([
      { kind: "changed", label: "Destinataire modifié", from: null, to: null },
      { kind: "changed", label: "Adresse modifiée", from: null, to: null },
    ]);
  });

  it("une personne effacée n'est pas un écart, une autre nommée depuis en est un", () => {
    const before = {
      ...purchaseOrderDraft(source()),
      recipient: { kind: "erased", at: AT },
    } as const;
    const nobody = purchaseOrderDraft(source({ contact: null }));
    const company = purchaseOrderDraft(source({ contact: null, companyName: "Office" }));
    expect(purchaseOrderChanges(before, nobody)).toEqual([]);
    expect(purchaseOrderChanges(before, before)).toEqual([]);
    expect(purchaseOrderChanges(before, company)).toMatchObject([
      { label: "Destinataire modifié" },
    ]);
  });
});

describe("l'organisateur et l'adresse effacée", () => {
  const erased = { kind: "erased", at: AT } as const;
  const formerly = { ...purchaseOrderDraft(source()), recipient: erased };
  const again = { orderSavedAt: LATER };

  it("changer ou renommer l'organisateur est un écart, comme en nommer un", () => {
    expect(between(source(), source({ organizerName: "Hôtel" }))).toEqual([
      { kind: "changed", label: "Commandé par", from: "Restaurant", to: "Hôtel" },
    ]);
    expect(between(source({ organizerName: null }), source())).toEqual([
      { kind: "changed", label: "Commandé par", from: null, to: "Restaurant" },
    ]);
  });

  it("une adresse effacée n'est pas un écart", () => {
    const fulfillment = { method: "delivery", address: null, erasedAt: AT } as const;
    expect(between(source(), order({ fulfillment }))).toEqual([]);
    expect(purchaseOrderChanges(formerly, purchaseOrderDraft(order({ fulfillment })))).toEqual([]);
  });

  /** Régression : une adresse ressaisie après l'effacement laissait le bon à jour. */
  it("🔴 une adresse ressaisie après l'effacement en est un, avec ou sans personne", () => {
    const said = (label: string) => ({ kind: "changed", label, from: null, to: null });
    const nobody = purchaseOrderDraft(source({ ...again, contact: null }));
    expect(purchaseOrderChanges(formerly, nobody)).toEqual([said("Adresse modifiée")]);
    expect(purchaseOrderChanges(formerly, purchaseOrderDraft(source(again)))).toEqual([
      said("Destinataire modifié"),
      said("Adresse modifiée"),
    ]);
  });

  it("face à un bon émis, qui ne date pas son adresse, l'écart se dit", () => {
    const { content, recipient } = purchaseOrderDraft(source({ contact: null }));
    expect(purchaseOrderChanges(formerly, { content, recipient })).toMatchObject([
      { label: "Adresse modifiée" },
    ]);
  });
});

describe("la personne d'un bon", () => {
  it("le contact, sinon la société ; un nom vide ne s'écrit pas ; rien pour un retrait", () => {
    const recipient = (over: Partial<PurchaseOrderSource>) =>
      purchaseOrderDraft(source(over)).recipient;
    expect(recipient({ companyName: "Office" })).toMatchObject({
      name: "Mme Roy",
      phone: "06 01 02 03 04",
    });
    expect(recipient({ contact: null, companyName: "Office" })).toMatchObject({
      name: "Office",
      phone: null,
    });
    expect(recipient({ contact: null, companyName: " " })).toMatchObject({ name: null });
    const fulfillment = { method: "pickup", pickupAddressId: "p", pickupName: "Labo" } as const;
    expect(recipient({ order: { ...source().order, fulfillment } })).toEqual({ kind: "none" });
  });
});
