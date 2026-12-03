import {
  EntityCollectionSettings,
  PRE_NOTIFICATION_DEFAULT_DAYS,
} from "../../entities/entity-collection-settings.js";
import { InvoiceIssuerSettings } from "../../../../../invoicing/issuer/domain/entities/invoice-issuer-settings.js";
import { EntityCannotCollectError } from "../../errors/accounting-errors.js";
import {
  creditorSnapshotOf,
  type SellerCreditor,
  type SellerIdentity,
} from "../entity-composition.js";

/**
 * L'émetteur figé se compose de la société (identité, compte créancier, lus au
 * canal `legal-entities`) et de la facturation et du prélèvement de l'entité
 * (`plan-legal-entities.md`, § 4.3).
 */

const IDENTITY: SellerIdentity = {
  id: "01JBXY000000000000000000LE",
  name: "La Folie Coffee",
  legalForm: "SAS",
  siren: "552100554",
  vatNumber: "FR40552100554",
  rcs: "Paris B 552 100 554",
  shareCapitalCents: 1_000_000,
  addressLines: ["12 rue des Lilas", "75011 Paris", "FR"],
  archived: false,
};

const CREDITOR: SellerCreditor = {
  ics: "FR72ZZZ123456",
  creditorIban: "FR1420041010050500013M02606",
  creditorBic: "CEPAFRPP751",
  accountHolder: "Crazeativity",
  accountAddressLines: ["Route de la Balme", "73150 Val d'Isère", "FR"],
  missingToCollect: [],
};

function snapshotOf(identity: SellerIdentity, creditor: SellerCreditor) {
  return creditorSnapshotOf(
    identity,
    creditor,
    InvoiceIssuerSettings.openFor(identity.id),
    EntityCollectionSettings.openFor(identity.id),
  );
}

describe("creditorSnapshotOf — encaisser demande tout", () => {
  it("refuse tant que l'ICS manque, en le nommant comme la société l'a nommé", () => {
    const creditor = {
      ...CREDITOR,
      ics: null,
      missingToCollect: ["l'identifiant créancier (ICS)"],
    };
    expect(() => snapshotOf(IDENTITY, creditor)).toThrow(EntityCannotCollectError);
    expect(() => snapshotOf(IDENTITY, creditor)).toThrow(/identifiant créancier/u);
  });

  it("refuse tant que le compte manque", () => {
    const creditor = {
      ...CREDITOR,
      creditorIban: null,
      creditorBic: null,
      accountHolder: null,
      accountAddressLines: null,
      missingToCollect: ["le compte bancaire de l'entité"],
    };
    expect(() => snapshotOf(IDENTITY, creditor)).toThrow(/compte bancaire/u);
  });

  it("refuse d'encaisser sous une entité archivée", () => {
    const creditor = { ...CREDITOR, missingToCollect: ["l'entité est archivée"] };
    expect(() => snapshotOf({ ...IDENTITY, archived: true }, creditor)).toThrow(/archivée/u);
  });

  it("rend un émetteur complet, prêt à imprimer", () => {
    expect(snapshotOf(IDENTITY, CREDITOR)).toEqual({
      legalEntityId: "01JBXY000000000000000000LE",
      name: "La Folie Coffee",
      legalForm: "SAS",
      siren: "552100554",
      vatNumber: "FR40552100554",
      rcs: "Paris B 552 100 554",
      shareCapitalCents: 1_000_000,
      addressLines: ["12 rue des Lilas", "75011 Paris", "FR"],
      ics: "FR72ZZZ123456",
      // Les deux réglages de mandat, à leur état de déclaration : rien à dire du
      // contrat, et récurrent — le régime de l'immense majorité des mandats.
      mandateContractDescription: "",
      mandatePaymentType: "recurrent",
      mandateScheme: "B2B",
      creditorBic: "CEPAFRPP751",
      accountHolder: "Crazeativity",
      accountAddressLines: ["Route de la Balme", "73150 Val d'Isère", "FR"],
      creditorIban: "FR1420041010050500013M02606",
      preNotificationDays: PRE_NOTIFICATION_DEFAULT_DAYS,
      collectionDaysAfterClosure: null,
      transferDueDaysAfterIssue: 15,
    });
  });

  it("rend une COPIE : une identité relue après un déménagement ne réécrit pas l'instantané", () => {
    const signed = snapshotOf(IDENTITY, CREDITOR);
    const moved = snapshotOf(
      { ...IDENTITY, addressLines: ["3 avenue du Port", "33000 Bordeaux", "FR"] },
      CREDITOR,
    );
    expect(signed.addressLines).toEqual(["12 rue des Lilas", "75011 Paris", "FR"]);
    expect(moved.addressLines).toContain("33000 Bordeaux");
  });
});
