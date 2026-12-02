import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { randomUUID } from "node:crypto";
import type { DeclareLegalEntityPayload } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { DomainError } from "../../../../../platform/shared/errors/app-error.js";
import { LegalEntities } from "../../../../../legal-entities/channels/gestures/legal-entities.js";
import {
  InMemoryEntityCollectionSettings,
  InMemoryInvoiceIssuerSettings,
} from "../../__tests__/entity-settings-doubles.js";
import { DeclareLegalEntityHandler } from "../declare-legal-entity.handler.js";
import { DeclareLegalEntityCommand } from "../legal-entity-commands.js";

/** SIREN dont la clé de Luhn est bonne. */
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

/** Un refus de donnée, comme le bloc en lève un sur un SIREN mal formé. */
class RefusedDeclaration extends DomainError {
  constructor() {
    super("test.declaration.refused", "SIREN refusé");
  }
}

/**
 * Le geste du bloc `legal-entities`, en mémoire : il frappe `le_<n>` et marque
 * son passage ; un SIREN qui n'a pas neuf chiffres est refusé, comme le ferait
 * le value object.
 */
class DeclaringEntities extends LegalEntities {
  readonly declared: DeclareLegalEntityPayload[] = [];

  constructor(private readonly log: string[] = []) {
    super();
  }

  declare(payload: DeclareLegalEntityPayload): Promise<{ id: string; name: string }> {
    if (payload.siren.length !== SIREN.length) {
      return Promise.reject(new RefusedDeclaration());
    }
    this.log.push("entity:declare");
    this.declared.push(payload);
    return Promise.resolve({ id: `le_${String(this.declared.length)}`, name: payload.name });
  }
}

function handler(
  entities: LegalEntities,
  issuers: InMemoryInvoiceIssuerSettings,
  settings: InMemoryEntityCollectionSettings,
  uow: DirectUnitOfWork = new DirectUnitOfWork(),
): DeclareLegalEntityHandler {
  return new DeclareLegalEntityHandler(entities, issuers, settings, uow, inMemoryIntents());
}

describe("DeclareLegalEntityHandler", () => {
  it("déclare la société par son bloc, et rend l'identifiant qu'il a frappé", async () => {
    const entities = new DeclaringEntities();

    const id = await handler(
      entities,
      new InMemoryInvoiceIssuerSettings(),
      new InMemoryEntityCollectionSettings(),
    ).execute(new DeclareLegalEntityCommand(DECLARATION, "staff_compta", randomUUID()));

    expect(id).toBe("le_1");
    expect(entities.declared).toEqual([DECLARATION]);
  });

  /**
   * plan-legal-entities.md § 9 bis a : une entité neuve sans ses deux lignes
   * n'aurait ni préfixe, ni réglages, ni instantané de créancier.
   */
  it("crée la société, sa facturation et les réglages du prélèvement avec les défauts de déclaration, dans la même transaction", async () => {
    const log: string[] = [];
    const issuers = new InMemoryInvoiceIssuerSettings(log);
    const settings = new InMemoryEntityCollectionSettings(log);

    const id = await handler(
      new DeclaringEntities(log),
      issuers,
      settings,
      new LoggingUnitOfWork(log),
    ).execute(new DeclareLegalEntityCommand(DECLARATION, "staff_compta", randomUUID()));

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
    expect(log).toEqual(["begin", "entity:declare", "issuer:save", "settings:save", "end"]);
  });

  it("n'écrit aucun réglage quand le bloc refuse la société", async () => {
    const issuers = new InMemoryInvoiceIssuerSettings();
    const settings = new InMemoryEntityCollectionSettings();

    await expect(
      handler(new DeclaringEntities(), issuers, settings).execute(
        new DeclareLegalEntityCommand(
          // Un SIRET collé dans le champ SIREN : l'erreur réaliste.
          { ...DECLARATION, siren: "81245678900021" },
          "staff_compta",
          randomUUID(),
        ),
      ),
    ).rejects.toBeInstanceOf(RefusedDeclaration);
    expect(issuers.rows.size).toBe(0);
    expect(settings.rows.size).toBe(0);
  });
});
