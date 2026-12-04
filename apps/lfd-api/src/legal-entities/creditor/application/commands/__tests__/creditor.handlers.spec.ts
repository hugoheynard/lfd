import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  InMemoryEntities,
  sampleEntity,
} from "../../../../entity/application/__tests__/legal-entity-doubles.js";
import { LegalEntityNotFoundError } from "../../../../entity/domain/errors/legal-entity-errors.js";
import { LEGAL_ENTITY_FACTS } from "../../../../entity/domain/events/legal-entity-facts.js";
import {
  CreditorIdentifierIsImmutableError,
  InvalidIbanError,
} from "../../../domain/errors/creditor-errors.js";
import { AssignCreditorIdentifierHandler } from "../assign-creditor-identifier.handler.js";
import {
  AssignCreditorIdentifierCommand,
  SetCreditorAccountCommand,
} from "../creditor-commands.js";
import { SetCreditorAccountHandler } from "../set-creditor-account.handler.js";

const NOW = new Date("2026-09-10T09:00:00.000Z");
const ICS = "FR72ZZZ123456";
/** IBAN d'exemple de la documentation EPC — clé mod-97 valide. */
const IBAN = "FR1420041010050500013M02606";
const ACCOUNT_PAYLOAD = {
  iban: IBAN,
  bic: "CEPAFRPP751",
  holder: "Crazeativity",
  line1: "Route de la Balme",
  line2: "",
  postalCode: "73150",
  city: "Val d'Isère",
  countryCode: "FR",
};

describe("AssignCreditorIdentifierHandler", () => {
  function doubles(): {
    handler: AssignCreditorIdentifierHandler;
    entities: InMemoryEntities;
    events: RecordingPublisher;
  } {
    const entities = new InMemoryEntities();
    entities.rows.set("le1", sampleEntity());
    const events = new RecordingPublisher();
    return {
      entities,
      events,
      handler: new AssignCreditorIdentifierHandler(
        entities,
        new FixedClock(NOW),
        events,
        new DirectUnitOfWork(),
      ),
    };
  }

  it("attribue l'ICS et le journalise — c'est lui qu'on cherchera devant un mandat contesté", async () => {
    const { handler, entities, events } = doubles();

    await handler.execute(new AssignCreditorIdentifierCommand("le1", ICS));

    expect(entities.rows.get("le1")?.toPersistence().ics).toBe(ICS);
    expect(events.traced[0]?.journalFact()).toMatchObject({
      type: LEGAL_ENTITY_FACTS.creditorIdentifierAssigned,
      payload: { ics: ICS },
    });
  });

  it("accepte le MÊME ICS rejoué — un double-clic n'est pas une faute", async () => {
    const { handler, entities } = doubles();

    await handler.execute(new AssignCreditorIdentifierCommand("le1", ICS));
    await handler.execute(new AssignCreditorIdentifierCommand("le1", "fr72-zzz 123456"));

    expect(entities.rows.get("le1")?.toPersistence().ics).toBe(ICS);
  });

  it("refuse un AUTRE ICS : les mandats signés portent l'ancien, imprimé", async () => {
    const { handler, entities } = doubles();
    await handler.execute(new AssignCreditorIdentifierCommand("le1", ICS));

    await expect(
      handler.execute(new AssignCreditorIdentifierCommand("le1", "FR72ZZZ999999")),
    ).rejects.toBeInstanceOf(CreditorIdentifierIsImmutableError);
    expect(entities.rows.get("le1")?.toPersistence().ics).toBe(ICS);
  });

  it("refuse en 404 sur une entité inconnue", async () => {
    const { handler } = doubles();

    await expect(
      handler.execute(new AssignCreditorIdentifierCommand("absente", ICS)),
    ).rejects.toBeInstanceOf(LegalEntityNotFoundError);
  });
});

describe("SetCreditorAccountHandler", () => {
  function doubles(): {
    handler: SetCreditorAccountHandler;
    entities: InMemoryEntities;
    events: RecordingPublisher;
  } {
    const entities = new InMemoryEntities();
    entities.rows.set("le1", sampleEntity());
    const events = new RecordingPublisher();
    return {
      entities,
      events,
      handler: new SetCreditorAccountHandler(
        entities,
        new FixedClock(NOW),
        new FixedIdGenerator("id"),
        events,
        new DirectUnitOfWork(),
      ),
    };
  }

  it("enregistre le compte, et le compte SEUL sort en quatre caractères", async () => {
    const { handler, entities, events } = doubles();

    await handler.execute(new SetCreditorAccountCommand("le1", ACCOUNT_PAYLOAD, "staff_author"));

    expect(entities.rows.get("le1")?.toPersistence().creditorIban).toBe(IBAN);
    const fact = events.traced[0]?.journalFact();
    expect(fact).toMatchObject({
      type: LEGAL_ENTITY_FACTS.creditorAccountChanged,
      payload: { last4: "2606" },
    });
    // 🔴 Régression : une trace se relit des années après, par du personnel qui
    // n'a pas à connaître le compte. L'IBAN ne doit apparaître NULLE PART dedans.
    expect(JSON.stringify(fact)).not.toContain(IBAN);
  });

  it("refuse un IBAN dont la clé mod-97 est fausse — la faute de frappe ne se voit pas à l'œil", async () => {
    const { handler, entities } = doubles();

    await expect(
      // Deux chiffres intervertis dans la clé.
      handler.execute(
        new SetCreditorAccountCommand(
          "le1",
          { ...ACCOUNT_PAYLOAD, iban: "FR4120041010050500013M02606" },
          "staff_author",
        ),
      ),
    ).rejects.toBeInstanceOf(InvalidIbanError);
    expect(entities.rows.get("le1")?.toPersistence().creditorIban).toBeNull();
  });

  /**
   * Le compte change toujours — on peut changer de banque, contrairement à
   * l'ICS —, mais une fois un compte confirmé, la modification attend un
   * second membre (quatre yeux, T0) : la commande la PROPOSE.
   */
  it("une seconde saisie est proposée, pas prise : le compte confirmé reste", async () => {
    const { handler, entities, events } = doubles();

    await handler.execute(new SetCreditorAccountCommand("le1", ACCOUNT_PAYLOAD, "staff_author"));
    await handler.execute(
      new SetCreditorAccountCommand(
        "le1",
        { ...ACCOUNT_PAYLOAD, iban: "FR7630006000011234567890189" },
        "staff_author",
      ),
    );

    expect(entities.rows.get("le1")?.toPersistence()).toMatchObject({
      creditorIban: IBAN,
      pendingCreditorIban: "FR7630006000011234567890189",
      pendingCreditorAccountId: "id_000002",
      pendingCreditorAccountProposedByStaffId: "staff_author",
      pendingCreditorAccountProposedAt: NOW,
    });
    const proposed = events.traced[1]?.journalFact();
    expect(proposed).toMatchObject({
      type: LEGAL_ENTITY_FACTS.creditorAccountProposed,
      payload: { pendingId: "id_000002", last4: "0189" },
    });
    expect(JSON.stringify(proposed)).not.toContain("FR7630006000011234567890189");
  });
});
