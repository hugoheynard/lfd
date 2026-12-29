import { KnownArticles } from "../../../../event/application/commands/__tests__/commerce-doubles.js";
import { AT } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import { ADDRESS } from "../../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import { PurchaseOrderNotFoundError } from "../../../../purchase-order/domain/errors/purchase-order-errors.js";
import { DAY, supplyScene, workshopOrder } from "../../__tests__/supply-scene.js";
import { GetSupplyDraftHandler } from "../get-supply-draft.handler.js";
import { GetSupplyDraftQuery } from "../get-supply-draft.query.js";

const CROISSANT = { sku: "VIE-001", name: "Croissant pur beurre", saleUnit: "piece" } as const;

function setup(options: Parameters<typeof supplyScene>[0] = {}) {
  const scene = supplyScene(options);
  const handler = new GetSupplyDraftHandler(scene.subjects, new KnownArticles([CROISSANT]));
  return {
    ...scene,
    draft: (id = "bon_1") => handler.execute(new GetSupplyDraftQuery("evt_1", id)),
  };
}

describe("GetSupplyDraftHandler", () => {
  it("rend le contenu figé, avec l'adresse et le client d'aujourd'hui", async () => {
    await expect(setup().draft()).resolves.toEqual({
      eventId: "evt_1",
      eventName: "Réveillon",
      purchaseOrderId: "bon_1",
      number: "BC-2026-0001",
      version: 1,
      organizerName: "Restaurant",
      day: DAY,
      time: "17:30",
      fulfillment: { method: "delivery", address: ADDRESS },
      contact: { name: "Mme Roy", phone: "06 01 02 03 04", email: null },
      orderNote: "Réveillon — commandé par Restaurant",
      lines: [{ sku: "VIE-001", label: "Croissant", saleUnit: "piece", quantity: 12, note: null }],
      leftOut: [],
      blocked: null,
    });
  });

  it("dit pourquoi il ne se commande pas, avec les mots de la passation, sans lever", async () => {
    const closed = workshopOrder({ status: "cancelled", closedBy: "staff_1", closedAt: AT });
    const { blocked } = await setup({ purchaseOrders: [closed] }).draft();
    expect(blocked).toMatch(/BC-2026-0001, version 1, est annulé/u);
  });

  it("le client effacé : ni contact ni adresse, et le brouillon se lit encore", async () => {
    const { event, draft } = setup();
    event.removeContact(AT);
    await expect(draft()).resolves.toMatchObject({
      contact: null,
      fulfillment: { method: "delivery", address: null },
      blocked: expect.stringContaining("n'a plus de client") as string,
    });
  });

  it("404 sur un bon inconnu", async () => {
    await expect(setup().draft("absent")).rejects.toThrow(PurchaseOrderNotFoundError);
  });
});
