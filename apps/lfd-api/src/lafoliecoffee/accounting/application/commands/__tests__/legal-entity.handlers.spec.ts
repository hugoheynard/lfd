import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { randomUUID } from "node:crypto";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { EntityCollectionSettings } from "../../../domain/entities/entity-collection-settings.js";
import { InvoiceIssuerSettings } from "../../../domain/entities/invoice-issuer-settings.js";
import { LegalEntity } from "../../../domain/entities/legal-entity.js";
import { creditorSnapshotOf } from "../../../domain/services/entity-composition.js";
import {
  InMemoryEntityCollectionSettings,
  InMemoryInvoiceIssuerSettings,
} from "../../__tests__/entity-settings-doubles.js";
import { ACCOUNTING_FACTS } from "../../../domain/events/accounting-facts.js";
import {
  CreditorIdentifierIsImmutableError,
  EntityCannotCollectError,
  InvalidIbanError,
  LegalEntityNotFoundError,
} from "../../../domain/errors/accounting-errors.js";
import { LegalEntityRepository } from "../../../domain/ports/legal-entity.repository.js";
import { CreditorIdentifier } from "../../../domain/value-objects/creditor-identifier.js";
import { Bic } from "../../../domain/value-objects/bic.js";
import { CreditorAccount } from "../../../domain/value-objects/creditor-account.js";
import { LegalAddress } from "../../../domain/value-objects/legal-address.js";
import { Iban } from "../../../domain/value-objects/iban.js";
import { Siren } from "../../../domain/value-objects/siren.js";
import { AssignCreditorIdentifierHandler } from "../assign-creditor-identifier.handler.js";
import { DeclareLegalEntityHandler } from "../declare-legal-entity.handler.js";
import {
  AssignCreditorIdentifierCommand,
  DeclareLegalEntityCommand,
  SetCreditorAccountCommand,
  SetLegalEntityArchivedCommand,
} from "../legal-entity-commands.js";
import { SetCreditorAccountHandler } from "../set-creditor-account.handler.js";
import { LastActiveLegalEntityError } from "../../../domain/errors/accounting-errors.js";
import { SetLegalEntityArchivedHandler } from "../set-legal-entity-archived.handler.js";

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

/** Le compte, côté domaine — le même RIB, en value objects. */
function account(over: { holder?: string } = {}) {
  return CreditorAccount.create({
    holder: over.holder ?? ACCOUNT_PAYLOAD.holder,
    address: LegalAddress.create(ACCOUNT_PAYLOAD),
    iban: Iban.create(ACCOUNT_PAYLOAD.iban),
    bic: Bic.create(ACCOUNT_PAYLOAD.bic),
  });
}
/** SIREN dont la clé de Luhn est bonne — un SIREN inventé se fait refuser, et c'est le sujet. */
const SIREN = "552100554";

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

/** Une unité de travail qui marque son début et sa fin. */
class LoggingUnitOfWork extends DirectUnitOfWork {
  constructor(private readonly log: string[]) {
    super();
  }

  override async run<T>(work: () => Promise<T>): Promise<T> {
    this.log.push("begin");
    const result = await super.run(work);
    this.log.push("end");
    return result;
  }
}

/** Dépôt en mémoire : il rend l'agrégat, il n'écrit pas de colonnes. */
class InMemoryEntities extends LegalEntityRepository {
  readonly rows = new Map<string, LegalEntity>();

  load(id: string): Promise<LegalEntity | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  save(entity: LegalEntity): Promise<void> {
    this.rows.set(entity.id, entity);
    return Promise.resolve();
  }

  /**
   * Le doublé calcule la réponse au lieu de la simuler : un doublé qui rendrait
   * `true` en dur laisserait la règle « on n'archive pas la dernière » verte
   * quoi qu'il arrive, ce qui est la façon habituelle de tester un garde-fou
   * sans jamais l'éprouver.
   */
  hasAnotherActive(exceptId: string): Promise<boolean> {
    const other = [...this.rows.values()].some((e) => e.id !== exceptId && !e.archived);
    return Promise.resolve(other);
  }
}

function sampleEntity(id = "le1"): LegalEntity {
  return LegalEntity.declare({
    id,
    name: "La Folie Douce",
    legalForm: "SAS",
    siren: Siren.create(SIREN),
    address: LegalAddress.create({
      line1: "12 rue du Fournil",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    }),
    rcs: "Chambéry B 552 100 554",
    shareCapitalCents: 1_000_000,
    vatNumber: "FR89552100554",
  });
}

describe("DeclareLegalEntityHandler", () => {
  it("déclare une entité SANS ICS ni compte — l'attente de la Banque de France est un état normal", async () => {
    const entities = new InMemoryEntities();
    const events = new RecordingPublisher();
    const handler = new DeclareLegalEntityHandler(
      entities,
      new InMemoryInvoiceIssuerSettings(),
      new InMemoryEntityCollectionSettings(),
      new FixedIdGenerator("le"),
      new FixedClock(NOW),
      events,
      new DirectUnitOfWork(),
      inMemoryIntents(),
    );

    const id = await handler.execute(
      new DeclareLegalEntityCommand(
        {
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
        },
        "staff_compta",
        randomUUID(),
      ),
    );

    const stored = entities.rows.get(id);
    expect(stored?.toPersistence()).toMatchObject({ ics: null, creditorIban: null });
    // Déclarée mais inutilisable : c'est exactement ce que la fiche doit dire.
    expect(stored?.canCollect()).toBe(false);
    expect(events.factTypes()).toEqual([ACCOUNTING_FACTS.legalEntityDeclared]);
  });

  /**
   * plan-legal-entities.md § 9 bis a : une entité neuve sans ses deux lignes
   * n'aurait ni préfixe, ni réglages, ni instantané de créancier.
   */
  it("crée la facturation et les réglages du prélèvement avec les défauts de déclaration, dans la même transaction", async () => {
    const log: string[] = [];
    const issuers = new InMemoryInvoiceIssuerSettings(log);
    const settings = new InMemoryEntityCollectionSettings(log);
    const handler = new DeclareLegalEntityHandler(
      new InMemoryEntities(),
      issuers,
      settings,
      new FixedIdGenerator("le"),
      new FixedClock(NOW),
      new RecordingPublisher(),
      new LoggingUnitOfWork(log),
      inMemoryIntents(),
    );

    const id = await handler.execute(
      new DeclareLegalEntityCommand(DECLARATION, "staff_compta", randomUUID()),
    );

    expect(issuers.rows.get(id)?.toPersistence()).toEqual({
      legalEntityId: id,
      invoicePrefix: null,
      invoiceLatePenaltyRateBasisPoints: null,
      invoiceRecoveryIndemnityCents: null,
      invoiceEarlyPaymentDiscount: null,
      transferDueDaysAfterIssue: 15,
      version: 0,
      invoicesIssued: false,
    });
    expect(settings.rows.get(id)?.toPersistence()).toEqual({
      legalEntityId: id,
      mandateContractDescription: "",
      mandatePaymentType: "recurrent",
      mandateScheme: "B2B",
      preNotificationDays: 14,
      autoCollectionEnabled: false,
      autoCollectionDelayHours: 1,
      collectionDaysAfterClosure: null,
      depositCutoffBusinessDays: null,
      depositCutoffTime: null,
      version: 0,
    });
    expect(settings.rows.get(id)?.bankLimitsToPersistence()).toEqual([]);
    expect(log).toEqual(["begin", "issuer:save", "settings:save", "end"]);
  });

  it("refuse un SIREN mal formé AVANT toute écriture", async () => {
    const entities = new InMemoryEntities();
    const handler = new DeclareLegalEntityHandler(
      entities,
      new InMemoryInvoiceIssuerSettings(),
      new InMemoryEntityCollectionSettings(),
      new FixedIdGenerator("le"),
      new FixedClock(NOW),
      new RecordingPublisher(),
      new DirectUnitOfWork(),
      inMemoryIntents(),
    );

    await expect(
      handler.execute(
        new DeclareLegalEntityCommand(
          {
            name: "La Folie Douce",
            legalForm: "SAS",
            // Un SIRET collé dans le champ SIREN : l'erreur réaliste.
            siren: "81245678900021",
            rcs: "",
            shareCapitalCents: 0,
            vatNumber: "",
            address: {
              line1: "12 rue du Fournil",
              line2: "",
              postalCode: "73000",
              city: "Chambéry",
              countryCode: "FR",
            },
          },
          "staff_compta",
          randomUUID(),
        ),
      ),
    ).rejects.toThrow();
    expect(entities.rows.size).toBe(0);
  });
});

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
      type: ACCOUNTING_FACTS.creditorIdentifierAssigned,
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
      type: ACCOUNTING_FACTS.creditorAccountChanged,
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
      type: ACCOUNTING_FACTS.creditorAccountProposed,
      payload: { pendingId: "id_000002", last4: "0189" },
    });
    expect(JSON.stringify(proposed)).not.toContain("FR7630006000011234567890189");
  });
});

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
    expect(() =>
      creditorSnapshotOf(
        archived!,
        InvoiceIssuerSettings.openFor("le1"),
        EntityCollectionSettings.openFor("le1"),
      ),
    ).toThrow(EntityCannotCollectError);
    expect(events.factTypes()).toEqual([ACCOUNTING_FACTS.legalEntityArchived]);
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
    expect(events.factTypes()).toEqual([ACCOUNTING_FACTS.legalEntityRestored]);
  });
});
