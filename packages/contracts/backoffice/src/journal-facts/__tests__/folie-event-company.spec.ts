import { z } from "zod";

import { FOLIE_EVENT_FACTS } from "../folie-event.js";

/**
 * Les faits qui n'appartiennent à aucune société : une clé des billets les sert
 * toutes. L'API les laisse passer le mur par la même liste, `UNWALLED_TYPES`
 * (`growth/domain/company-wall.ts`). Un fait de plus s'inscrit aux deux.
 */
const WITHOUT_COMPANY = [
  "folie_event_ticketing_key.rotated",
  "folie_event_ticketing_key.withdrawn",
];

const requiredOf = (entry: (typeof FOLIE_EVENT_FACTS)[keyof typeof FOLIE_EVENT_FACTS]) =>
  z.toJSONSchema(entry.payload, { unrepresentable: "any" }).required;

/**
 * Le journal ne montre un fait de Folie Event qu'à qui gère SA société, lue
 * dans `legalEntityId`. Un fait qui ne la porterait pas serait caché à tous.
 */
describe("les faits de Folie Events", () => {
  const facts = Object.entries(FOLIE_EVENT_FACTS);

  it.each(facts.filter(([type]) => !WITHOUT_COMPANY.includes(type)))(
    "%s porte sa société, obligatoire",
    (_type, entry) => {
      expect(requiredOf(entry)).toContain("legalEntityId");
    },
  );

  it("seuls les faits des clés, communes à toutes les sociétés, n'en portent pas", () => {
    const without = facts
      .filter(([, entry]) => !requiredOf(entry)?.includes("legalEntityId"))
      .map(([type]) => type);
    expect(without.sort()).toEqual(WITHOUT_COMPANY);
  });

  it("portent tous le préfixe que le mur du journal surveille", () => {
    const strays = Object.keys(FOLIE_EVENT_FACTS).filter(
      (type) => !type.startsWith("folie_event_"),
    );
    expect(strays).toEqual([]);
  });
});
