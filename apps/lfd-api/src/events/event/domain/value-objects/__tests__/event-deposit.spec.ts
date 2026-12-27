import { InvalidEventOrderTermsError } from "../../errors/event-order-terms-errors.js";
import { EventDeposit } from "../event-deposit.js";

describe("EventDeposit", () => {
  it("accepte une somme en centimes, et un pourcentage aux deux bornes", () => {
    expect(EventDeposit.of({ kind: "amount", amountCents: 1 }).value).toEqual({
      kind: "amount",
      amountCents: 1,
    });
    for (const percent of [1, 100]) {
      expect(EventDeposit.of({ kind: "percent", percent }).value).toEqual({
        kind: "percent",
        percent,
      });
    }
  });

  it.each([0, -1, 10.5, Number.NaN, 2_147_483_648])("refuse la somme %p", (amountCents) => {
    expect(() => EventDeposit.of({ kind: "amount", amountCents })).toThrow(
      InvalidEventOrderTermsError,
    );
  });

  it.each([0, 101, 33.3])("refuse le pourcentage %p", (percent) => {
    expect(() => EventDeposit.of({ kind: "percent", percent })).toThrow(
      InvalidEventOrderTermsError,
    );
  });
});
