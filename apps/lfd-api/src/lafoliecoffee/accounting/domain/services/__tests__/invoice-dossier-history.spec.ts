import { historyCell, placeCell } from "../invoice-dossier-history-cells.js";
import {
  neverHandedOver,
  orderHistory,
  type DossierHandoverFact,
  type DossierStopFact,
} from "../invoice-dossier-history.js";

/** Dates absolues comparées entre elles seulement — jamais à l'horloge (CLAUDE.md §5). */
const at = (iso: string): Date => new Date(iso);

const COUNTER: DossierHandoverFact = {
  handedOverAt: at("2026-09-14T07:30:00.000Z"),
  via: "manual",
  atDoor: false,
  afterTheFact: null,
};

function stop(overrides: Partial<DossierStopFact>): DossierStopFact {
  return {
    serviceDay: "2026-09-15",
    placedAt: at("2026-09-14T15:00:00.000Z"),
    departedAt: at("2026-09-15T06:00:00.000Z"),
    closedAt: at("2026-09-15T09:00:00.000Z"),
    broughtBackAt: null,
    ...overrides,
  };
}

describe("orderHistory", () => {
  it("un retrait au comptoir : un fait, sa voie, et aucune date de tournée", () => {
    const history = orderHistory(COUNTER, []);

    expect(history.events).toEqual([
      {
        kind: "handed_over",
        at: COUNTER.handedOverAt,
        serviceDay: null,
        via: "manual",
        afterTheFact: null,
      },
    ]);
    expect(history.handedOver).toBe(true);
    expect(history.actualDeliveryDay).toBeNull();
  });

  it("un dépôt se lit « déposé », même avec une preuve", () => {
    const history = orderHistory(
      {
        handedOverAt: at("2026-09-15T09:00:00.000Z"),
        via: "deposit",
        atDoor: true,
        afterTheFact: null,
      },
      [stop({})],
    );

    expect(history.events.map((event) => event.kind)).toEqual(["departed", "deposited"]);
    expect(history.actualDeliveryDay).toBe("2026-09-15");
  });

  it("rapporté puis replacé : la frise le dit, et la date réelle est celle de la tournée qui a livré", () => {
    const first = stop({ broughtBackAt: at("2026-09-15T08:00:00.000Z") });
    const second = stop({
      serviceDay: "2026-09-17",
      placedAt: at("2026-09-16T10:00:00.000Z"),
      departedAt: at("2026-09-17T06:00:00.000Z"),
      closedAt: at("2026-09-17T08:00:00.000Z"),
    });
    const handover = {
      handedOverAt: at("2026-09-17T08:00:00.000Z"),
      via: "scan",
      atDoor: true,
      afterTheFact: null,
    } as const;

    const history = orderHistory(handover, [second, first]);

    expect(history.events.map((event) => [event.kind, event.serviceDay])).toEqual([
      ["departed", "2026-09-15"],
      ["brought_back", "2026-09-15"],
      ["replaced", "2026-09-17"],
      ["departed", "2026-09-17"],
      ["handed_over_at_door", null],
    ]);
    expect(history.actualDeliveryDay).toBe("2026-09-17");
  });

  it("rapporté et pas encore replacé : aucun retrait, aucune date de livraison", () => {
    const history = orderHistory(null, [stop({ broughtBackAt: at("2026-09-15T08:00:00.000Z") })]);

    expect(history.handedOver).toBe(false);
    expect(history.actualDeliveryDay).toBeNull();
    expect(history.events.map((event) => event.kind)).toEqual(["departed", "brought_back"]);
  });

  it("une tournée encore au dépôt ne dit pas « parti »", () => {
    expect(orderHistory(null, [stop({ departedAt: null, closedAt: null })]).events).toEqual([]);
  });
});

describe("neverHandedOver", () => {
  it("nomme les bons sans aucun fait de retrait, dans l'ordre du dossier", () => {
    const record = (reference: string, handover: DossierHandoverFact | null) => ({
      order: { reference },
      history: orderHistory(handover, []),
    });
    const records = [record("ORD-1", null), record("ORD-2", COUNTER), record("ORD-3", null)];

    expect(neverHandedOver(records)).toEqual(["ORD-1", "ORD-3"]);
  });
});

describe("les cellules CSV", () => {
  it("dit le lieu en toutes lettres, avec ou sans adresse", () => {
    expect(placeCell({ method: "delivery", label: null, address: "3 rue Y, 69001 Lyon" })).toBe(
      "Livraison — 3 rue Y, 69001 Lyon",
    );
    expect(placeCell({ method: "pickup", label: null, address: null })).toBe("Retrait");
  });

  it("écrit la frise, et « aucun fait de retrait » quand il n'y en a pas", () => {
    expect(historyCell(orderHistory(COUNTER, []))).toBe(
      "retiré au comptoir 2026-09-14T07:30:00.000Z (saisie)",
    );
    expect(historyCell(orderHistory(null, [stop({ closedAt: null })]))).toBe(
      "parti en tournée 2026-09-15T06:00:00.000Z (tournée du 2026-09-15) · aucun fait de retrait",
    );
  });
});

describe("un retrait enregistré après coup (rattrapage)", () => {
  const RECORDED_AT = at("2026-09-16T10:00:00.000Z");

  it("la frise porte la marque : quand, pourquoi, et l'heure inconnue", () => {
    const mark = { recordedAt: RECORDED_AT, reason: "Scan raté", timeKnown: false };
    const history = orderHistory({ ...COUNTER, handedOverAt: RECORDED_AT, afterTheFact: mark }, []);

    expect(history.events).toEqual([
      {
        kind: "handed_over",
        at: RECORDED_AT,
        serviceDay: null,
        via: "manual",
        afterTheFact: mark,
      },
    ]);
    expect(history.handedOver).toBe(true);
    expect(historyCell(history)).toBe(
      "retiré au comptoir 2026-09-16T10:00:00.000Z (saisie, enregistré après coup le 2026-09-16T10:00:00.000Z, heure non connue : Scan raté)",
    );
  });

  it("avec une heure connue, la cellule ne dit pas « heure non connue »", () => {
    const mark = { recordedAt: RECORDED_AT, reason: "Livreur sans réseau", timeKnown: true };

    expect(historyCell(orderHistory({ ...COUNTER, afterTheFact: mark }, []))).toBe(
      "retiré au comptoir 2026-09-14T07:30:00.000Z (saisie, enregistré après coup le 2026-09-16T10:00:00.000Z : Livreur sans réseau)",
    );
  });

  it("un fait de livraison ne porte jamais de marque d'après coup", () => {
    const events = orderHistory(null, [
      stop({ broughtBackAt: at("2026-09-15T08:00:00.000Z") }),
    ]).events;

    expect(events.map((event) => event.afterTheFact)).toEqual([null, null]);
  });
});
