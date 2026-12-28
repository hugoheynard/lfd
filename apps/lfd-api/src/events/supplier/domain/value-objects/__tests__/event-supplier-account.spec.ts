import {
  EventSupplierAccountNotInHouseError,
  EventSupplierAccountPendingError,
  EventSupplierBuyerNotOfAccountError,
} from "../../errors/event-supplier-errors.js";
import { type EventAccountStanding, EventSupplierAccount } from "../event-supplier-account.js";

const HOUSE: EventAccountStanding = {
  name: "Maison événements",
  isPending: false,
  payerIsInHouse: true,
  buyers: [{ userId: "u_1", name: "Camille Durand" }],
};

describe("EventSupplierAccount.designate", () => {
  it("fige les noms lus au commerce", () => {
    expect(EventSupplierAccount.designate("c_1", "u_1", HOUSE).toState()).toEqual({
      companyId: "c_1",
      companyName: "Maison événements",
      buyerUserId: "u_1",
      buyerName: "Camille Durand",
    });
  });

  it("refuse un compte en attente, non maison, ou l'acheteur d'un autre", () => {
    const designate = (standing: EventAccountStanding, buyer = "u_1") => {
      return () => EventSupplierAccount.designate("c_1", buyer, standing);
    };
    expect(designate({ ...HOUSE, isPending: true })).toThrow(EventSupplierAccountPendingError);
    expect(designate({ ...HOUSE, payerIsInHouse: false })).toThrow(
      EventSupplierAccountNotInHouseError,
    );
    expect(designate(HOUSE, "u_2")).toThrow(EventSupplierBuyerNotOfAccountError);
  });
});
