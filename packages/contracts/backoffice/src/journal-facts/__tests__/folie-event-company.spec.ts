import { z } from "zod";

import { FOLIE_EVENT_FACTS } from "../folie-event.js";

/**
 * Le journal ne montre un fait de Folie Event qu'à qui gère SA société, lue
 * dans `legalEntityId`. Un fait qui ne la porterait pas serait caché à tous.
 */
describe("les faits de Folie Events", () => {
  it.each(Object.entries(FOLIE_EVENT_FACTS))("%s porte sa société, obligatoire", (_type, entry) => {
    const schema = z.toJSONSchema(entry.payload, { unrepresentable: "any" });
    expect(schema.required).toContain("legalEntityId");
  });

  it("portent tous le préfixe que le mur du journal surveille", () => {
    const strays = Object.keys(FOLIE_EVENT_FACTS).filter(
      (type) => !type.startsWith("folie_event_"),
    );
    expect(strays).toEqual([]);
  });
});
