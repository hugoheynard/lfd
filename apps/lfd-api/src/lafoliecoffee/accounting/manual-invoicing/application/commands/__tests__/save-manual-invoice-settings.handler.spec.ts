import {
  InvalidLedgerCodeError,
  ReservedLedgerCodeError,
} from "../../../../domain/errors/ledger-account-errors.js";
import { LegalEntityNotFoundError } from "../../../../domain/errors/accounting-errors.js";
import { SaveManualInvoiceSettingsCommand } from "../save-manual-invoice-settings.command.js";
import { SaveManualInvoiceSettingsHandler } from "../save-manual-invoice-settings.handler.js";
import { REF_ENTITY, referenceWorld } from "./manual-invoicing-reference-doubles.js";

const SETTINGS = {
  paymentDueDays: 15,
  defaultPaymentChoice: "transfer" as const,
  quoteValidityDays: 30,
  sundryCustomersLedgerCode: "CDIVERS",
};

function handler() {
  const w = referenceWorld();
  return {
    w,
    save: new SaveManualInvoiceSettingsHandler(
      w.settings,
      w.settingsWriting,
      w.entities,
      w.events,
      w.uow,
      w.clock,
    ),
  };
}

describe("régler la facture libre d'une société", () => {
  it("écrit et journalise ; les mêmes valeurs reposées n'écrivent ni ne journalisent rien", async () => {
    const { w, save } = handler();
    const command = new SaveManualInvoiceSettingsCommand(REF_ENTITY, SETTINGS, "staff_1");

    await save.execute(command);
    await save.execute(command);

    await expect(w.settings.of(REF_ENTITY)).resolves.toMatchObject(SETTINGS);
    expect(w.events.factTypes()).toEqual(["legal_entity.manual_invoice_settings_changed"]);
  });

  it("l'envoi des factures : absent de la saisie, celui en place est gardé ; changé, il est journalisé", async () => {
    const { w, save } = handler();

    await save.execute(
      new SaveManualInvoiceSettingsCommand(
        REF_ENTITY,
        { ...SETTINGS, noticeSending: "automatic" },
        "staff_1",
      ),
    );
    await save.execute(new SaveManualInvoiceSettingsCommand(REF_ENTITY, SETTINGS, "staff_1"));

    await expect(w.settings.of(REF_ENTITY)).resolves.toMatchObject({ noticeSending: "automatic" });
    expect(w.events.factTypes()).toEqual(["legal_entity.manual_invoice_settings_changed"]);
    expect(w.events.traced[0]?.journalFact().payload).toMatchObject({ noticeSending: "automatic" });
  });

  it("refuse un code « clients divers » hors de la forme C…", async () => {
    const { w, save } = handler();

    await expect(
      save.execute(
        new SaveManualInvoiceSettingsCommand(
          REF_ENTITY,
          { ...SETTINGS, sundryCustomersLedgerCode: "411000" },
          "staff_1",
        ),
      ),
    ).rejects.toThrow(InvalidLedgerCodeError);
    expect(w.events.factTypes()).toEqual([]);
  });

  it("refuse le code des ventes aux particuliers en « clients divers »", async () => {
    const { w, save } = handler();

    await expect(
      save.execute(
        new SaveManualInvoiceSettingsCommand(
          REF_ENTITY,
          { ...SETTINGS, sundryCustomersLedgerCode: "CLFCCLIENPART" },
          "staff_1",
        ),
      ),
    ).rejects.toThrow(ReservedLedgerCodeError);
    expect(w.events.factTypes()).toEqual([]);
  });

  it("refuse une société inconnue", async () => {
    const { save } = handler();

    await expect(
      save.execute(new SaveManualInvoiceSettingsCommand("inconnue", SETTINGS, "staff_1")),
    ).rejects.toThrow(LegalEntityNotFoundError);
  });
});
