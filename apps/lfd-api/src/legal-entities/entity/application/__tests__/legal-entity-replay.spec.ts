import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { AssignCreditorIdentifierHandler } from "../../../creditor/application/commands/assign-creditor-identifier.handler.js";
import {
  AssignCreditorIdentifierCommand,
  SetCreditorAccountCommand,
} from "../../../creditor/application/commands/creditor-commands.js";
import { SetCreditorAccountHandler } from "../../../creditor/application/commands/set-creditor-account.handler.js";
import type { LegalEntity } from "../../domain/entities/legal-entity.js";
import { CorrectLegalEntityHandler } from "../commands/correct-legal-entity.handler.js";
import {
  CorrectLegalEntityCommand,
  SetLegalEntityArchivedCommand,
} from "../commands/legal-entity-commands.js";
import { SetLegalEntityArchivedHandler } from "../commands/set-legal-entity-archived.handler.js";
import { InMemoryEntities, sampleEntity } from "./legal-entity-doubles.js";

/**
 * **Une saisie rejouée ne refait rien** — la fiche de l'entité émettrice. Un
 * double clic ou un réseau qui rejoue la même requête trouve la valeur déjà
 * posée : ni écriture, ni fait au journal, ni proposition de compte de plus.
 * Les instants ne sont comparés qu'entre eux.
 */
const NOW = new Date("2026-09-10T09:00:00.000Z");
const LATER = new Date("2026-09-11T09:00:00.000Z");
const ADDRESS = {
  line1: "12 rue du Fournil",
  line2: "",
  postalCode: "73000",
  city: "Chambéry",
  countryCode: "FR",
};
const ACCOUNT_PAYLOAD = {
  iban: "FR1420041010050500013M02606",
  bic: "CEPAFRPP751",
  holder: "Crazeativity",
  line1: "Route de la Balme",
  line2: "",
  postalCode: "73150",
  city: "Val d'Isère",
  countryCode: "FR",
};
const OTHER_IBAN = "FR7630006000011234567890189";

/** Le dépôt en mémoire, qui compte ses écritures. */
class MemoryEntities extends InMemoryEntities {
  saves = 0;

  override save(entity: LegalEntity): Promise<void> {
    this.saves += 1;
    return super.save(entity);
  }
}

function world(clock = new FixedClock(NOW)) {
  const entities = new MemoryEntities();
  for (const id of ["le1", "le2"]) {
    entities.rows.set(id, sampleEntity(id));
  }
  return { entities, events: new RecordingPublisher(), clock, uow: new DirectUnitOfWork() };
}

describe("La fiche de la société — une saisie rejouée", () => {
  /** Régression : la même correction rejouée réécrivait `legal_entity.corrected`. */
  it("la même correction n'écrit rien et ne rejournalise pas", async () => {
    const w = world();
    const handler = new CorrectLegalEntityHandler(w.entities, w.clock, w.events, w.uow);
    const payload = {
      name: "La Folie Douce SAS",
      legalForm: "SAS",
      rcs: "Chambéry B 552 100 554",
      shareCapitalCents: 1_000_000,
      vatNumber: "FR89552100554",
      address: ADDRESS,
    };

    await handler.execute(new CorrectLegalEntityCommand("le1", payload));
    await handler.execute(new CorrectLegalEntityCommand("le1", payload));

    expect(w.events.traced).toHaveLength(1);
    expect(w.entities.saves).toBe(1);
  });
  /** Régression : le même ICS rejoué rejournalisait son attribution. */
  it("le même ICS rejoué ne rejournalise pas son attribution", async () => {
    const w = world();
    const handler = new AssignCreditorIdentifierHandler(w.entities, w.clock, w.events, w.uow);

    await handler.execute(new AssignCreditorIdentifierCommand("le1", "FR72ZZZ123456"));
    await handler.execute(new AssignCreditorIdentifierCommand("le1", "FR72ZZZ123456"));

    expect(w.events.traced).toHaveLength(1);
  });
  /** Régression : un archivage rejoué re-datait l'archivage et le rejournalisait. */
  it("un archivage rejoué garde sa date et ne rejournalise pas", async () => {
    const clock = new FixedClock(NOW);
    const w = world(clock);
    const handler = new SetLegalEntityArchivedHandler(w.entities, clock, w.events, w.uow);

    await handler.execute(new SetLegalEntityArchivedCommand("le1", true));
    clock.set(LATER);
    await handler.execute(new SetLegalEntityArchivedCommand("le1", true));

    expect(w.entities.rows.get("le1")?.toPersistence().archivedAt).toEqual(NOW);
    expect(w.events.traced).toHaveLength(1);
  });
  /**
   * Régression : la première saisie du compte rejouée devenait une proposition
   * de ce même compte, à faire confirmer par un second membre.
   */
  it("la première saisie du compte rejouée ne propose pas le compte déjà en place", async () => {
    const w = world();
    const handler = accountHandler(w);

    await handler.execute(new SetCreditorAccountCommand("le1", ACCOUNT_PAYLOAD, "staff_a"));
    await handler.execute(new SetCreditorAccountCommand("le1", ACCOUNT_PAYLOAD, "staff_a"));

    expect(w.entities.rows.get("le1")?.toPersistence().pendingCreditorIban).toBeNull();
    expect(w.events.traced).toHaveLength(1);
  });
  /**
   * Régression : une proposition rejouée en remplaçait une autre, sous un
   * identifiant neuf — la confirmation en cours chez le second membre était
   * refusée comme périmée.
   */
  it("une proposition rejouée garde son identifiant et ne rejournalise pas", async () => {
    const w = world();
    const handler = accountHandler(w);
    const proposal = { ...ACCOUNT_PAYLOAD, iban: OTHER_IBAN };
    await handler.execute(new SetCreditorAccountCommand("le1", ACCOUNT_PAYLOAD, "staff_a"));

    await handler.execute(new SetCreditorAccountCommand("le1", proposal, "staff_a"));
    await handler.execute(new SetCreditorAccountCommand("le1", proposal, "staff_a"));

    expect(w.entities.rows.get("le1")?.toPersistence()).toMatchObject({
      pendingCreditorIban: OTHER_IBAN,
      pendingCreditorAccountId: "id_000002",
    });
    expect(w.events.traced).toHaveLength(2);
  });
});

function accountHandler(w: ReturnType<typeof world>): SetCreditorAccountHandler {
  return new SetCreditorAccountHandler(
    w.entities,
    w.clock,
    new FixedIdGenerator("id"),
    w.events,
    w.uow,
  );
}
