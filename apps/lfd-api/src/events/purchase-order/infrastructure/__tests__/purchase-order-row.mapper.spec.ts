import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { AT } from "../../../event/domain/entities/__tests__/event-fixtures.js";
import {
  type PurchaseOrderRow,
  purchaseOrderColumns,
  purchaseOrderStateFromRow,
} from "../purchase-order-row.mapper.js";

const FORMER_CONTENT = {
  schema: 1,
  eventName: "Réveillon",
  orderName: "Buffet",
  day: "2026-12-31",
  time: "17:30",
  handover: { method: "pickup", pickupName: "Labo" },
  supplierName: "Cuisine",
  lines: [],
};

function row(content: PurchaseOrderRow["content"]): PurchaseOrderRow {
  return {
    id: "bon_1",
    orderId: "o1",
    supplierId: "cuisine",
    number: "BC-2026-0001",
    version: 1,
    status: "issued",
    content,
    recipientName: null,
    recipientPhone: null,
    deliveryAddress: null,
    recipientErasedAt: null,
    issuedBy: "staff_1",
    issuedAt: AT,
    closedBy: null,
    closedAt: null,
  };
}

describe("le contenu figé d'un bon", () => {
  it("🔴 d'avant l'organisateur, se relit sans organisateur", () => {
    expect(purchaseOrderStateFromRow(row(FORMER_CONTENT)).content.organizerName).toBeNull();
  });

  it("garde l'organisateur qu'il a figé, à l'aller comme au retour", () => {
    const state = purchaseOrderStateFromRow(row({ ...FORMER_CONTENT, organizerName: "Hôtel" }));
    expect(state.content.organizerName).toBe("Hôtel");
    expect(purchaseOrderColumns(state).content).toMatchObject({
      schema: 1,
      organizerName: "Hôtel",
    });
  });

  it("refuse toujours une clé inconnue", () => {
    expect(() =>
      purchaseOrderStateFromRow(row({ ...FORMER_CONTENT, recipientName: "Mme Roy" })),
    ).toThrow(CorruptedRecordError);
  });
});
