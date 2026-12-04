import { localToInstant } from "@lfd/contracts";

import { SELLER_FACTS } from "../../../../invoicing/channels/__tests__/invoicing-fixtures.js";

import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { ModeDatesTimeline } from "../../domain/services/mode-dates-timeline.js";
import type { ModeTimelines } from "../../domain/services/payer-timeline.js";
import { CommerceIssuanceCalendar } from "../commerce-issuance-calendar.js";

/** Les instants ne sont comparés qu'entre eux : aucune horloge n'est lue. */
function paris(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`${day} ${time} n'existe pas à Paris`);
  }
  return instant;
}
const EVE = paris("2027-01-31", "22:00");
const AFTERNOON = paris("2027-01-15", "15:00");

class Issuers extends InvoiceIssuersReader {
  constructor(private readonly ids: readonly string[] | "down") {
    super();
  }

  activeIssuers(): ReturnType<InvoiceIssuersReader["activeIssuers"]> {
    if (this.ids === "down") {
      return Promise.reject(new TypeError("base injoignable"));
    }
    return Promise.resolve(this.ids.map((legalEntityId) => ({ ...SELLER_FACTS, legalEntityId })));
  }
}

class DefaultModeDates extends BillingModeDatesReader {
  readonly asked: string[] = [];

  timelinesOf(legalEntityId: string): Promise<ModeTimelines> {
    this.asked.push(legalEntityId);
    return Promise.resolve({
      monthly: ModeDatesTimeline.defaultOf("monthly"),
      semimonthly: ModeDatesTimeline.defaultOf("semimonthly"),
      weekly: ModeDatesTimeline.defaultOf("weekly"),
    });
  }
}

class NoPayerModes extends PayerBillingModesReader {
  segmentsOf(): ReturnType<PayerBillingModesReader["segmentsOf"]> {
    return Promise.resolve([]);
  }

  segmentsOfPayer(): ReturnType<PayerBillingModesReader["segmentsOfPayer"]> {
    return Promise.resolve([]);
  }
}

describe("CommerceIssuanceCalendar", () => {
  it("lit le calendrier de chaque entité en service", async () => {
    const modeDates = new DefaultModeDates();
    const calendar = new CommerceIssuanceCalendar(
      new Issuers(["lfd", "lfc"]),
      modeDates,
      new NoPayerModes(),
    );

    expect(await calendar.forbiddenUntil(EVE)).toEqual(paris("2027-02-01", "13:45"));
    expect(modeDates.asked).toEqual(["lfd", "lfc"]);
  });

  it("sans entité en service, suit le mensuel au 1er", async () => {
    const calendar = new CommerceIssuanceCalendar(
      new Issuers([]),
      new DefaultModeDates(),
      new NoPayerModes(),
    );

    expect(await calendar.forbiddenUntil(AFTERNOON)).toBeNull();
  });

  it("une lecture en panne se lève : l'appelant refuse", async () => {
    const calendar = new CommerceIssuanceCalendar(
      new Issuers("down"),
      new DefaultModeDates(),
      new NoPayerModes(),
    );

    await expect(calendar.forbiddenUntil(AFTERNOON)).rejects.toThrow("base injoignable");
  });
});
