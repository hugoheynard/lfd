import { EntityInvoicingSettings } from "../entity-invoicing-settings.js";

/**
 * Les réglages de la facturation d'une entité : l'émission automatique, et
 * l'instant d'allumage qui borne ce qu'elle tente. Les instants sont comparés
 * entre eux seulement, jamais à l'horloge.
 */

const ID = "01JBXY000000000000000000LE";
const FIRST = new Date("2026-11-30T22:50:00.000Z");
const LATER = new Date("2026-12-02T09:00:00.000Z");

describe("EntityInvoicingSettings", () => {
  it("une entité jamais basculée est éteinte, sans ligne, en version 0", () => {
    const settings = EntityInvoicingSettings.absent(ID);

    expect(settings.autoInvoicingSince).toBeNull();
    expect(settings.toPersistence()).toEqual({
      legalEntityId: ID,
      autoInvoicingSince: null,
      version: 0,
      stored: false,
    });
  });

  it("allumer pose l'instant et dit que l'état change", () => {
    const settings = EntityInvoicingSettings.absent(ID);

    expect(settings.enableAutoInvoicing(FIRST)).toBe(true);
    expect(settings.autoInvoicingSince).toEqual(FIRST);
  });

  it("rallumer un réglage allumé ne bouge pas l'instant et ne change rien", () => {
    const settings = EntityInvoicingSettings.reconstitute({
      legalEntityId: ID,
      autoInvoicingSince: FIRST,
      version: 3,
    });

    expect(settings.enableAutoInvoicing(LATER)).toBe(false);
    expect(settings.autoInvoicingSince).toEqual(FIRST);
  });

  it("éteindre efface l'instant ; rallumer en pose un nouveau", () => {
    const settings = EntityInvoicingSettings.absent(ID);
    settings.enableAutoInvoicing(FIRST);

    expect(settings.disableAutoInvoicing()).toBe(true);
    expect(settings.autoInvoicingSince).toBeNull();
    expect(settings.enableAutoInvoicing(LATER)).toBe(true);
    expect(settings.autoInvoicingSince).toEqual(LATER);
  });

  it("éteindre un réglage éteint ne change rien", () => {
    expect(EntityInvoicingSettings.absent(ID).disableAutoInvoicing()).toBe(false);
  });

  it("une écriture réussie monte la version et marque la ligne comme existante", () => {
    const settings = EntityInvoicingSettings.absent(ID);
    settings.enableAutoInvoicing(FIRST);

    settings.persistedAsNextVersion();

    expect(settings.toPersistence()).toMatchObject({ version: 1, stored: true });
  });

  it("une ligne relue est existante et garde sa version", () => {
    const settings = EntityInvoicingSettings.reconstitute({
      legalEntityId: ID,
      autoInvoicingSince: null,
      version: 2,
    });

    expect(settings.toPersistence()).toMatchObject({ version: 2, stored: true });
  });
});
