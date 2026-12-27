import {
  EventCustomerForInternalError,
  EventHouseForCustomerError,
  EventInternalQuoteError,
  EventQuoteBuyerMismatchError,
  EventQuoteLinkedError,
  EventQuoteWithoutCustomerError,
} from "../../errors/event-purpose-errors.js";
import { EventPurpose } from "../event-purpose.js";
import { agreedTerms, customer } from "./order-terms-fixtures.js";

const QUOTE = { id: "q_1", number: "DV-1", companyId: "c_1" };
const CUSTOMER = agreedTerms();
const HOUSE = agreedTerms({ customer: customer({ payerIsInHouse: true }), settlement: "in_house" });

const untold = EventPurpose.unknown;
const internal = untold.withKind("internal");
const forCustomer = untold.withKind("customer");
const quoted = forCustomer.withQuote(QUOTE, CUSTOMER);

describe("EventPurpose, le client", () => {
  it("tant que le type n'est pas dit, une maison et un client passent", () => {
    expect(() => untold.assertAccepts(HOUSE, null)).not.toThrow();
    expect(() => untold.assertAccepts(CUSTOMER, null)).not.toThrow();
  });

  it("interne veut une maison, « pour un client » n'en veut pas", () => {
    expect(() => internal.assertAccepts(HOUSE, null)).not.toThrow();
    expect(() => internal.assertAccepts(CUSTOMER, null)).toThrow(EventCustomerForInternalError);
    expect(() => forCustomer.assertAccepts(HOUSE, null)).toThrow(EventHouseForCustomerError);
  });

  it("un devis rattaché retient le client, pas son règlement", () => {
    const other = agreedTerms({ companyId: "c_2" });
    expect(() => quoted.assertAccepts(other, CUSTOMER)).toThrow(EventQuoteLinkedError);
    expect(() =>
      quoted.assertAccepts(agreedTerms({ settlement: "transfer" }), CUSTOMER),
    ).not.toThrow();
  });
});

describe("EventPurpose, le devis", () => {
  it("se rattache au nom du client enregistré, et se détache", () => {
    expect(quoted.quoteId).toBe("q_1");
    expect(quoted.withoutQuote()).toEqual(forCustomer);
  });

  it("refuse un événement interne, sans client, ou un devis au nom d'un autre", () => {
    expect(() => internal.withQuote(QUOTE, HOUSE)).toThrow(EventInternalQuoteError);
    expect(() => untold.withQuote(QUOTE, HOUSE)).toThrow(EventInternalQuoteError);
    expect(() => forCustomer.withQuote(QUOTE, null)).toThrow(EventQuoteWithoutCustomerError);
    for (const companyId of ["c_2", null]) {
      expect(() => forCustomer.withQuote({ ...QUOTE, companyId }, CUSTOMER)).toThrow(
        EventQuoteBuyerMismatchError,
      );
    }
  });

  it("un événement qui a un devis ne devient pas interne", () => {
    expect(() => quoted.withKind("internal")).toThrow(EventQuoteLinkedError);
    expect(quoted.withKind("customer").quoteId).toBe("q_1");
  });
});
