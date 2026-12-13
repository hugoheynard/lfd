import { StopLoading } from "../../domain/entities/stop-loading.js";
import { stopOf } from "../commands/__tests__/loading-doubles.js";
import { readinessOf } from "../delivery-departure-support.js";

/*
 * Ce que « Partir » sait de chaque arrêt : une commande prise sur la vitrine
 * part en vrac, sans bac, et son arrêt est chargé — mais seulement tant
 * qu'aucun bac ne lui est déclaré (livraison du jour sur stock, § 4.3).
 */

const NOW = new Date(0);
const REFERENCES = new Map([["o_1", "ORD-1"]]);

function loaded(binId: string) {
  return {
    id: `l_${binId}`,
    binId,
    loadedAt: NOW,
    loadedBy: "staff_1",
    loadedVia: "scan" as const,
    createdAt: NOW,
  };
}

function stateOf(loading: StopLoading, loose: readonly string[]) {
  return readinessOf([loading], REFERENCES, { received: new Set(), loose: new Set(loose) })[0];
}

describe("readinessOf — la commande en vrac", () => {
  it("une commande en vrac sans bac est chargée", () => {
    const loading = StopLoading.restore(stopOf("o_1", { bins: [] }));

    expect(stateOf(loading, ["o_1"])).toEqual({
      stopId: "r_1_s1",
      reference: "ORD-1",
      state: "loaded",
      binsToRedo: [],
    });
  });

  it("une commande en vrac dont seuls des bacs annulés restent est chargée", () => {
    const loading = StopLoading.restore(
      stopOf("o_1", { bins: [{ id: "b_1", code: "AAAAAA", voided: true, partnerOrderId: null }] }),
    );

    expect(stateOf(loading, ["o_1"])?.state).toBe("loaded");
  });

  it("une commande en vrac à qui l'on a déclaré un bac non chargé est partielle", () => {
    const loading = StopLoading.restore(stopOf("o_1", { loads: [loaded("b_1")] }));

    expect(stateOf(loading, ["o_1"])?.state).toBe("partial");
  });

  it("une commande fabriquée sans bac reste non étiquetée", () => {
    const loading = StopLoading.restore(stopOf("o_1", { bins: [] }));

    expect(stateOf(loading, [])?.state).toBe("unlabelled");
  });

  it("le vrac ne vaut que pour une commande : un transfert sans bac reste non étiqueté", () => {
    const loading = StopLoading.restore(
      stopOf("o_1", { subject: { kind: "transfer", transferId: "o_1" }, bins: [] }),
    );

    expect(stateOf(loading, ["o_1"])?.state).toBe("unlabelled");
  });
});
