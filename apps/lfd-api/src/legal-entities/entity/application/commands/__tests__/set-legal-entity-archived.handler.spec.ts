import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Bic } from "../../../../creditor/domain/value-objects/bic.js";
import { CreditorAccount } from "../../../../creditor/domain/value-objects/creditor-account.js";
import { CreditorIdentifier } from "../../../../creditor/domain/value-objects/creditor-identifier.js";
import { Iban } from "../../../../creditor/domain/value-objects/iban.js";
import { LastActiveLegalEntityError } from "../../../domain/errors/legal-entity-errors.js";
import { LEGAL_ENTITY_FACTS } from "../../../domain/events/legal-entity-facts.js";
import { LegalAddress } from "../../../domain/value-objects/legal-address.js";
import { InMemoryEntities, sampleEntity } from "../../__tests__/legal-entity-doubles.js";
import { SetLegalEntityArchivedCommand } from "../legal-entity-commands.js";
import { SetLegalEntityArchivedHandler } from "../set-legal-entity-archived.handler.js";

const NOW = new Date("2026-09-10T09:00:00.000Z");
const ICS = "FR72ZZZ123456";

/** Le compte, côté domaine — un RIB recopié, en value objects. */
function account(): CreditorAccount {
  return CreditorAccount.create({
    holder: "Crazeativity",
    address: LegalAddress.create({
      line1: "Route de la Balme",
      line2: "",
      postalCode: "73150",
      city: "Val d'Isère",
      countryCode: "FR",
    }),
    iban: Iban.create("FR1420041010050500013M02606"),
    bic: Bic.create("CEPAFRPP751"),
  });
}

describe("SetLegalEntityArchivedHandler", () => {
  /**
   * La règle porte sur l'ENSEMBLE, pas sur l'instance : `archive()` ne peut pas
   * la tenir, un agrégat ne voyant pas ses frères. Elle vit donc dans le
   * handler, et c'est ici qu'elle s'éprouve — l'e2e la reprend sur le fil.
   */
  it("REFUSE d'archiver la dernière entité en service, et n'écrit rien", async () => {
    const entities = new InMemoryEntities();
    entities.rows.set("le1", sampleEntity());
    const events = new RecordingPublisher();
    const handler = new SetLegalEntityArchivedHandler(
      entities,
      new FixedClock(NOW),
      events,
      new DirectUnitOfWork(),
    );

    await expect(handler.execute(new SetLegalEntityArchivedCommand("le1", true))).rejects.toThrow(
      LastActiveLegalEntityError,
    );
    expect(entities.rows.get("le1")?.archived).toBe(false);
    // Aucun fait publié : un refus qui aurait journalisé ferait croire à un
    // archivage qui n'a pas eu lieu.
    expect(events.published).toHaveLength(0);
  });

  it("laisse TOUJOURS remettre en service — ça ne peut qu'ajouter un émetteur", async () => {
    const entities = new InMemoryEntities();
    const entity = sampleEntity();
    entity.archive(NOW);
    entities.rows.set("le1", entity);
    const handler = new SetLegalEntityArchivedHandler(
      entities,
      new FixedClock(NOW),
      new RecordingPublisher(),
      new DirectUnitOfWork(),
    );

    await handler.execute(new SetLegalEntityArchivedCommand("le1", false));
    expect(entities.rows.get("le1")?.archived).toBe(false);
  });

  it("archive sans rien effacer, et l'entité archivée n'encaisse plus", async () => {
    const entities = new InMemoryEntities();
    const entity = sampleEntity();
    entity.assignCreditorIdentifier(CreditorIdentifier.create(ICS));
    entity.setCreditorAccount(account(), { id: "pending_1", staffId: "staff_author", at: NOW });
    entities.rows.set("le1", entity);
    // Une seconde entité, sans quoi le handler refuse : on n'archive pas la
    // dernière en service.
    entities.rows.set("le2", sampleEntity("le2"));
    const events = new RecordingPublisher();
    const handler = new SetLegalEntityArchivedHandler(
      entities,
      new FixedClock(NOW),
      events,
      new DirectUnitOfWork(),
    );

    expect(entity.canCollect()).toBe(true);
    await handler.execute(new SetLegalEntityArchivedCommand("le1", true));

    const archived = entities.rows.get("le1");
    expect(archived?.archived).toBe(true);
    expect(archived?.canCollect()).toBe(false);
    // Rien n'est effacé : l'identité reste lisible pour les documents qui la citent.
    expect(archived?.toPersistence()).toMatchObject({ ics: ICS, name: "La Folie Douce" });
    expect(archived?.missingToCollect()).toEqual(["l'entité est archivée"]);
    expect(events.factTypes()).toEqual([LEGAL_ENTITY_FACTS.archived]);
  });

  it("remise en service : le fait dit lequel des deux sens on a pris", async () => {
    const entities = new InMemoryEntities();
    const entity = sampleEntity();
    entity.archive(NOW);
    entities.rows.set("le1", entity);
    const events = new RecordingPublisher();

    await new SetLegalEntityArchivedHandler(
      entities,
      new FixedClock(NOW),
      events,
      new DirectUnitOfWork(),
    ).execute(new SetLegalEntityArchivedCommand("le1", false));

    expect(entities.rows.get("le1")?.archived).toBe(false);
    expect(events.factTypes()).toEqual([LEGAL_ENTITY_FACTS.restored]);
  });
});
