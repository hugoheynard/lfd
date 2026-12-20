import type { FulfillmentWindow } from "@lfd/contracts";

import { NO_DELIVERY_DEFAULTS } from "../../ports/delivery-defaults.reader.js";
import { agreeFulfillment, type FulfillmentDefaults } from "../agreed-fulfillment.js";
import { agreeWithWindow } from "../delivery-window.js";

/**
 * La note et la procédure de l'adresse sont recopiées dans l'acheminement
 * convenu à la passation, telles quelles : la commande ne les choisit pas,
 * elle les fige pour que ses papiers ne bougent plus.
 */
const NOTHING: FulfillmentDefaults = { contact: null, signatureRequired: false, window: null };
const STEPS = [
  { title: "Portail", body: "Code 1234" },
  { title: "Cuisine", body: "" },
];
const BEFORE_SIX: FulfillmentWindow = { start: null, end: "06:00" };

describe("l'acheminement convenu — les consignes de l'adresse", () => {
  it("recopie la note et les étapes, dans leur ordre", () => {
    const agreed = agreeFulfillment(
      {},
      { ...NOTHING, addressNote: "Sonner au 2", procedure: STEPS },
    );

    expect(agreed.addressNote).toBe("Sonner au 2");
    expect(agreed.procedure).toEqual(STEPS);
  });

  it("sans réglage, fige une note vide et aucune étape", () => {
    const agreed = agreeFulfillment({}, NOTHING);

    expect(agreed.addressNote).toBe("");
    expect(agreed.procedure).toEqual([]);
  });

  it("la passation les porte jusqu'à la commande, depuis les réglages de l'adresse", () => {
    const agreed = agreeWithWindow(
      { method: "delivery", window: BEFORE_SIX },
      {
        ...NO_DELIVERY_DEFAULTS,
        deadlines: ["06:00"],
        addressNote: "Porte du fond",
        procedure: STEPS,
      },
      "deadline",
      "pro",
    );

    expect(agreed.addressNote).toBe("Porte du fond");
    expect(agreed.procedure).toEqual(STEPS);
  });

  it("une adresse sans consignes n'a rien à figer", () => {
    const agreed = agreeWithWindow(
      { method: "delivery", window: BEFORE_SIX },
      { ...NO_DELIVERY_DEFAULTS, deadlines: ["06:00"] },
      "deadline",
      "pro",
    );

    expect(agreed.addressNote).toBe("");
    expect(agreed.procedure).toEqual([]);
  });
});
