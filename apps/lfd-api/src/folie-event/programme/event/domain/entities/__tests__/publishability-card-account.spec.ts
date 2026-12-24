import { Event } from "../event.js";
import type { PaymentSettingsInput } from "../event-payment.js";
import {
  missingToPublish,
  missingToStayOnline,
  type PublicationConditions,
} from "../publishability.js";
import { NO_SEATS_IN_USE } from "../seats-in-use.js";
import { NO_ENTRY_RULES } from "../../value-objects/entry-rules.js";

// Les dates ne se comparent qu'entre elles.
const NOW = new Date("2026-03-01T10:00:00.000Z");

const INPUT = {
  title: { fr: "Années 80" },
  text: null,
  posterUrl: null,
  slug: "annees-80",
  opensAt: null,
};
const PAYMENT: PaymentSettingsInput = {
  vatRatePercent: 5.5,
  holdMinutes: 10,
  latePaymentPolicy: "refund",
  paymentMethods: ["card"],
  cardAccount: "lfc-stripe",
};

function content(priceCents: number) {
  const event = Event.draft({ id: "e1", number: "EV-2026-0042", legalEntityId: "arcs" }, INPUT, {
    venue: null,
    theme: null,
  });
  let n = 0;
  event.setTicketTypes(
    [
      {
        name: { fr: "Plein" },
        priceCents,
        quota: null,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
      },
    ],
    () => `t${String((n += 1))}`,
    1,
    NO_SEATS_IN_USE,
    [],
  );
  event.setPayment(PAYMENT, 2, []);
  const { sessions, ticketTypes } = event.toPersistence();
  return {
    details: {
      ...INPUT,
      venueId: "v1",
      themeId: null,
      posterUrl: "a.png",
      ...NO_ENTRY_RULES,
      needsSeatingPlan: false,
      sellsAfterStart: false,
    },
    sessions,
    ticketTypes,
    payment: event.payment,
  };
}

const conditions = (cardAccountsReady: readonly string[]): PublicationConditions => ({
  now: NOW,
  companyInService: true,
  sellerCannotInvoice: [],
  venueInService: true,
  cardAccountsReady,
});

describe("Publier un payant : le compte doit encaisser pour la société (plan-e4, § 6)", () => {
  it("dit de rattacher un compte quand la société n'en a aucun de prêt", () => {
    expect(missingToPublish(content(2500), conditions([]))).toContain(
      "faites rattacher un compte de carte prêt à la société : « lfc-stripe » n'encaisse pas pour elle",
    );
  });

  it("nomme les comptes prêts quand celui coché n'en est pas", () => {
    expect(missingToPublish(content(2500), conditions(["arcs-stripe"]))).toContain(
      "choisissez un compte qui encaisse pour la société (« arcs-stripe ») : « lfc-stripe » ne l'est pas",
    );
  });

  it("compte prêt : le payant se publie, il ne manque que la séance", () => {
    expect(missingToPublish(content(2500), conditions(["lfc-stripe"]))).toEqual([
      "ajoutez une séance",
    ]);
  });

  it("un événement gratuit ne lit pas les comptes", () => {
    expect(missingToPublish(content(0), conditions([]))).toEqual(["ajoutez une séance"]);
  });
});

describe("Écrire sur un payant en ligne : la même règle qu'à la publication (plan-e4, § 13)", () => {
  it("relit le compte quand le geste touche aux prix ou au paiement", () => {
    expect(missingToStayOnline(content(2500), [])).toContain(
      "faites rattacher un compte de carte prêt à la société : « lfc-stripe » n'encaisse pas pour elle",
    );
    expect(missingToStayOnline(content(2500), ["lfc-stripe"])).toEqual(["ajoutez une séance"]);
  });

  it("un geste qui ne touche ni aux prix ni au paiement ne relit pas le compte", () => {
    expect(missingToStayOnline(content(2500), null)).toEqual(["ajoutez une séance"]);
  });
});

describe("Publier un payant : la société doit pouvoir facturer (plan-e5, § 12.5)", () => {
  const cannot = "L'entité « Les Arcs » n'a pas de préfixe de numéro de facture.";

  it("un payant ne se publie pas tant que la société ne facture pas, et la phrase le dit", () => {
    const unready = { ...conditions(["lfc-stripe"]), sellerCannotInvoice: [cannot] };
    expect(missingToPublish(content(2500), unready)).toEqual(["ajoutez une séance", cannot]);
  });

  it("un événement gratuit ne demande pas de facture", () => {
    const unready = { ...conditions([]), sellerCannotInvoice: [cannot] };
    expect(missingToPublish(content(0), unready)).toEqual(["ajoutez une séance"]);
  });
});
