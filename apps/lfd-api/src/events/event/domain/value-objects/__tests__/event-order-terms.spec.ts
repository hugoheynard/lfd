import {
  EventAccountSettlementRefusedError,
  EventBuyerNotOfCustomerError,
  EventDepositNotAllowedError,
  EventInHousePayerSettlementError,
  EventPayerNotInHouseError,
  EventPublicPayerLinkRefusedError,
  InvalidEventOrderTermsError,
} from "../../errors/event-order-terms-errors.js";
import { EventOrderTerms } from "../event-order-terms.js";
import { agreedTerms, customer } from "./order-terms-fixtures.js";

describe("EventOrderTerms.agree", () => {
  it("fige le nom du client et celui de l'acheteur", () => {
    expect(agreedTerms()).toMatchObject({
      companyId: "c_1",
      companyName: "Office du tourisme",
      buyerUserId: "u_1",
      buyerName: "Camille Durand",
      settlement: "account",
    });
  });

  it("refuse un acheteur qui n'est pas de ce client", () => {
    expect(() => agreedTerms({ buyerUserId: "u_autre" })).toThrow(EventBuyerNotOfCustomerError);
  });

  it("payeur maison : interne accepté, compte et lien refusés même avec un crédit", () => {
    const inHouse = customer({ payerIsInHouse: true, settlesOnAccount: true });
    expect(agreedTerms({ customer: inHouse, settlement: "in_house" }).settlement).toBe("in_house");
    for (const settlement of ["account", "link", "transfer"] as const) {
      expect(() => agreedTerms({ customer: inHouse, settlement })).toThrow(
        EventInHousePayerSettlementError,
      );
    }
  });

  it("refuse le règlement interne à un payeur qui n'est pas maison", () => {
    expect(() => agreedTerms({ settlement: "in_house" })).toThrow(EventPayerNotInHouseError);
  });

  it("sans crédit : le lien passe, le compte non", () => {
    const noCredit = customer({ settlesOnAccount: false });
    expect(agreedTerms({ customer: noCredit, settlement: "link" }).settlement).toBe("link");
    expect(() => agreedTerms({ customer: noCredit })).toThrow(EventAccountSettlementRefusedError);
    expect(() => agreedTerms({ customer: noCredit })).toThrow(/lien de paiement/u);
  });

  it("payeur public : le compte passe, le lien jamais, et aucun refus n'y renvoie", () => {
    const publicPayer = customer({ payerIsPublic: true });
    expect(agreedTerms({ customer: publicPayer }).settlement).toBe("account");
    expect(() => agreedTerms({ customer: publicPayer, settlement: "link" })).toThrow(
      EventPublicPayerLinkRefusedError,
    );
    const withoutCredit = customer({ payerIsPublic: true, settlesOnAccount: false });
    expect(() => agreedTerms({ customer: withoutCredit })).toThrow(/Choisissez le virement, ou/u);
  });

  it("le virement passe sans crédit, organisme public compris", () => {
    for (const payerIsPublic of [false, true]) {
      const payer = customer({ payerIsPublic, settlesOnAccount: false });
      expect(agreedTerms({ customer: payer, settlement: "transfer" }).settlement).toBe("transfer");
    }
  });

  it("l'acompte se convient avec un virement ou un lien, jamais au compte ni en interne", () => {
    const deposit = { kind: "percent", percent: 30 } as const;
    for (const settlement of ["transfer", "link"] as const) {
      expect(agreedTerms({ settlement, deposit }).deposit).toEqual(deposit);
    }
    expect(() => agreedTerms({ deposit })).toThrow(EventDepositNotAllowedError);
    expect(() =>
      agreedTerms({
        customer: customer({ payerIsInHouse: true }),
        settlement: "in_house",
        deposit,
      }),
    ).toThrow(EventDepositNotAllowedError);
  });

  it("refuse un acompte mal formé", () => {
    expect(() =>
      agreedTerms({ settlement: "transfer", deposit: { kind: "amount", amountCents: 0 } }),
    ).toThrow(InvalidEventOrderTermsError);
  });
});

describe("EventOrderTerms.rehydrate", () => {
  it("relit un état convenu à l'identique", () => {
    const terms = agreedTerms();
    expect(EventOrderTerms.rehydrate(terms)).toEqual(terms);
  });
});
