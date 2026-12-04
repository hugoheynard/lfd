import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { LEGAL_ENTITY_FACTS } from "../../domain/events/legal-entity-facts.js";
import { DeclareLegalEntityGesture } from "../declare-legal-entity.js";
import { InMemoryEntities, SIREN } from "./legal-entity-doubles.js";

const NOW = new Date("2026-09-10T09:00:00.000Z");

/** Une déclaration complète, telle que l'écran l'envoie. */
const DECLARATION = {
  name: "La Folie Douce",
  legalForm: "SAS",
  siren: SIREN,
  rcs: "",
  shareCapitalCents: 1_000_000,
  vatNumber: "",
  address: {
    line1: "12 rue du Fournil",
    line2: "",
    postalCode: "73000",
    city: "Chambéry",
    countryCode: "FR",
  },
};

function gesture(entities: InMemoryEntities, events: RecordingPublisher) {
  return new DeclareLegalEntityGesture(
    entities,
    new FixedIdGenerator("le"),
    new FixedClock(NOW),
    events,
  );
}

describe("LegalEntities.declare", () => {
  it("déclare une entité SANS ICS ni compte — l'attente de la Banque de France est un état normal", async () => {
    const entities = new InMemoryEntities();
    const events = new RecordingPublisher();

    const { id, name } = await gesture(entities, events).declare(DECLARATION);

    expect(name).toBe("La Folie Douce");
    const stored = entities.rows.get(id);
    expect(stored?.toPersistence()).toMatchObject({ ics: null, creditorIban: null });
    // Déclarée mais inutilisable : c'est exactement ce que la fiche doit dire.
    expect(stored?.canCollect()).toBe(false);
    expect(events.factTypes()).toEqual([LEGAL_ENTITY_FACTS.declared]);
    expect(events.traced[0]?.journalFact()).toMatchObject({
      subjectType: "legal_entity",
      subjectId: id,
      occurredAt: NOW,
      payload: { name: "La Folie Douce", siren: SIREN },
    });
  });

  it("refuse un SIREN mal formé AVANT toute écriture, et ne journalise rien", async () => {
    const entities = new InMemoryEntities();
    const events = new RecordingPublisher();

    await expect(
      // Un SIRET collé dans le champ SIREN : l'erreur réaliste.
      gesture(entities, events).declare({ ...DECLARATION, siren: "81245678900021" }),
    ).rejects.toThrow();
    expect(entities.rows.size).toBe(0);
    expect(events.traced).toHaveLength(0);
  });
});
