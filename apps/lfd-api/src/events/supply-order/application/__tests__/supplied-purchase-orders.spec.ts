import { AT } from "../../../event/domain/entities/__tests__/event-fixtures.js";
import { EventNotFoundError } from "../../../event/domain/errors/event-errors.js";
import { PurchaseOrderNotFoundError } from "../../../purchase-order/domain/errors/purchase-order-errors.js";
import {
  SupplyAlreadyOrderedError,
  SupplyOtherDayError,
} from "../../domain/errors/supply-order-errors.js";
import { linkedOrder } from "./supply-doubles.js";
import { DAY, supplyScene, workshopOrder } from "./supply-scene.js";

const REQUEST = { eventId: "evt_1", purchaseOrderId: "bon_1", day: DAY };
const placement = (orderId = "ord_1") => ({ ...REQUEST, orderId, staffUserId: "staff_2" });

describe("SuppliedPurchaseOrders", () => {
  it("juge sans rien écrire, puis rattache", async () => {
    const { files, port } = supplyScene();
    await port.judge(REQUEST);
    expect(files.live.size).toBe(0);
    await port.attach(placement());
    expect([...files.live.values()]).toMatchObject([
      { purchaseOrderId: "bon_1", orderId: "ord_1" },
    ]);
  });

  it("404 sur un événement ou un bon inconnu, et sur le bon d'un autre événement", async () => {
    const { port } = supplyScene();
    await expect(port.judge({ ...REQUEST, eventId: "absent" })).rejects.toThrow(EventNotFoundError);
    for (const over of [{ purchaseOrderId: "absent" }, { eventId: "evt_2" }]) {
      await expect(port.judge({ ...REQUEST, ...over })).rejects.toThrow(PurchaseOrderNotFoundError);
    }
  });

  it("🔴 le rattachement rejuge : un refus n'écrit aucun lien", async () => {
    const { files, port } = supplyScene();
    await expect(port.attach({ ...placement(), day: "2026-12-06" })).rejects.toThrow(
      SupplyOtherDayError,
    );
    expect(files.live.size).toBe(0);
  });

  it("🔴 la version 2 du bon ne commande pas une seconde fois, et nomme la commande", async () => {
    const second = workshopOrder({ id: "bon_2", version: 2 });
    const { files, port } = supplyScene({
      purchaseOrders: [workshopOrder(), second],
      linked: [linkedOrder()],
    });
    await port.attach(placement());
    const again = port.attach({ ...placement("ord_2"), purchaseOrderId: "bon_2" });
    await expect(again).rejects.toThrow(SupplyAlreadyOrderedError);
    await expect(again).rejects.toThrow(/LFC-1/u);
    expect([...files.live.values()]).toMatchObject([{ orderId: "ord_1" }]);
  });

  it("annulée, elle laisse sa place : l'ancien lien se referme, le neuf prend le relais", async () => {
    const { files, port } = supplyScene({ linked: [linkedOrder({ state: "cancelled" })] });
    await port.attach(placement());
    await port.attach(placement("ord_2"));
    expect(files.released).toMatchObject([{ orderId: "ord_1" }]);
    expect([...files.live.values()]).toMatchObject([{ orderId: "ord_2" }]);
  });

  it("date le lien à l'horloge, au nom de qui commande", async () => {
    const { files, port } = supplyScene();
    await port.attach(placement());
    expect(files.gestures).toEqual([{ by: "staff_2", at: AT }]);
  });
});
