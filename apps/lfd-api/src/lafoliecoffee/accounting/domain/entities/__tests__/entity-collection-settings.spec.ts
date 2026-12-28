import { InvalidLegalEntityError } from "../../errors/accounting-errors.js";
import { CollectionBeforeNoticeError } from "../../errors/collection-schedule-errors.js";
import { MandateDefaults } from "../../value-objects/mandate-defaults.js";
import {
  EntityCollectionSettings,
  PRE_NOTIFICATION_DEFAULT_DAYS,
  PRE_NOTIFICATION_MAX_DAYS,
} from "../entity-collection-settings.js";

/**
 * Les réglages du prélèvement d'une entité (`entity_collection_settings`,
 * plan-legal-entities.md § 2.3) : pré-notification, calendrier, automatisme,
 * réglages des mandats — et la règle qui lie les deux premiers.
 */

const ID = "01JBXY000000000000000000LE";
const SCHEDULE = { delayHours: 1, daysAfterClosure: null, depositCutoff: null };

function opened(): EntityCollectionSettings {
  return EntityCollectionSettings.openFor(ID);
}

describe("EntityCollectionSettings — à l'ouverture", () => {
  it("naît à 14 jours, B2B récurrent sans description, sans automatisme ni calendrier", () => {
    expect(opened().toPersistence()).toEqual({
      legalEntityId: ID,
      mandateContractDescription: "",
      mandatePaymentType: "recurrent",
      mandateScheme: "B2B",
      preNotificationDays: PRE_NOTIFICATION_DEFAULT_DAYS,
      autoCollectionEnabled: false,
      procedureMode: "complete",
      autoCollectionDelayHours: 1,
      collectionDaysAfterClosure: null,
      depositCutoffBusinessDays: null,
      depositCutoffTime: null,
      version: 0,
    });
    expect(PRE_NOTIFICATION_DEFAULT_DAYS).toBe(14);
  });
});

describe("EntityCollectionSettings — le délai de pré-notification", () => {
  it("se règle par entité : c'est une négociation bancaire, pas un déploiement", () => {
    const settings = opened();
    expect(settings.setPreNotificationDays(5)).toBe(true);
    expect(settings.preNotificationDays).toBe(5);
    expect(settings.setPreNotificationDays(5)).toBe(false);
  });

  it("refuse moins de 3 jours, en le disant (Hugo, 2026-10-24)", () => {
    const settings = opened();
    expect(() => settings.setPreNotificationDays(2)).toThrow(/au moins 3 jours/u);
    expect(() => settings.setPreNotificationDays(1)).toThrow(InvalidLegalEntityError);
    settings.setPreNotificationDays(3);
    expect(settings.preNotificationDays).toBe(3);
  });

  it("relit telle quelle une entité réglée à 2 jours avant le minimum de 3", () => {
    const legacy = EntityCollectionSettings.reconstitute({
      ...opened().toPersistence(),
      preNotificationDays: 2,
    });
    expect(legacy.preNotificationDays).toBe(2);
  });

  it("refuse un délai nul, négatif, fractionnaire ou déraisonnable", () => {
    const settings = opened();
    expect(() => settings.setPreNotificationDays(0)).toThrow(InvalidLegalEntityError);
    expect(() => settings.setPreNotificationDays(-3)).toThrow(InvalidLegalEntityError);
    expect(() => settings.setPreNotificationDays(1.5)).toThrow(/entier/u);
    expect(() => settings.setPreNotificationDays(PRE_NOTIFICATION_MAX_DAYS + 1)).toThrow(
      InvalidLegalEntityError,
    );
  });
});

describe("EntityCollectionSettings — le calendrier de prélèvement (PA1)", () => {
  it("refuse une échéance N plus courte que le délai de pré-notification", () => {
    const settings = opened();
    expect(() => settings.setCollectionSchedule({ ...SCHEDULE, daysAfterClosure: 4 })).toThrow(
      CollectionBeforeNoticeError,
    );
    expect(settings.collectionSchedule.daysAfterClosure).toBeNull();
  });

  it("refuse de porter le délai de pré-notification au-dessus d'un N réglé — l'autre sens", () => {
    const settings = opened();
    settings.setPreNotificationDays(4);
    settings.setCollectionSchedule({ ...SCHEDULE, daysAfterClosure: 4 });

    expect(() => settings.setPreNotificationDays(5)).toThrow(/clôture \+ 4 jours.*5 jours/su);
    expect(settings.preNotificationDays).toBe(4);
  });

  it("laisse le délai monter librement quand N n'est pas réglé — il le suit", () => {
    const settings = opened();
    settings.setPreNotificationDays(30);
    expect(settings.toPersistence()).toMatchObject({
      preNotificationDays: 30,
      collectionDaysAfterClosure: null,
    });
  });

  it("dit si le calendrier a changé : une saisie rejouée n'est pas un fait", () => {
    const settings = opened();
    const cutoff = { businessDaysBefore: 2, time: "16:00" };
    expect(settings.setCollectionSchedule({ ...SCHEDULE, depositCutoff: cutoff })).toBe(true);
    expect(settings.setCollectionSchedule({ ...SCHEDULE, depositCutoff: { ...cutoff } })).toBe(
      false,
    );
  });

  it("active et désactive l'automatisme, et dit si l'état a changé", () => {
    const settings = opened();
    expect(settings.setAutoCollection(false)).toBe(false);
    expect(settings.setAutoCollection(true)).toBe(true);
    expect(settings.autoCollectionEnabled).toBe(true);
  });

  it("relit ses réglages sans rien perdre", () => {
    const settings = opened();
    settings.setAutoCollection(true);
    settings.setCollectionSchedule({
      delayHours: 3,
      daysAfterClosure: 20,
      depositCutoff: { businessDaysBefore: 2, time: "16:00" },
    });
    const written = settings.toPersistence();
    expect(EntityCollectionSettings.reconstitute(written).toPersistence()).toEqual(written);
  });
});

describe("EntityCollectionSettings — les mandats", () => {
  it("change de schéma et dit si quelque chose a changé", () => {
    const settings = opened();
    expect(settings.changeMandateScheme("B2B")).toBe(false);
    expect(settings.changeMandateScheme("CORE")).toBe(true);
    expect(settings.mandateScheme).toBe("CORE");
  });

  it("garde son schéma quand les réglages de mandat changent", () => {
    const settings = opened();
    settings.changeMandateScheme("CORE");
    settings.setMandateDefaults(MandateDefaults.create("Fourniture de viennoiseries", "one_off"));
    expect(settings.toPersistence()).toMatchObject({
      mandateScheme: "CORE",
      mandateContractDescription: "Fourniture de viennoiseries",
      mandatePaymentType: "one_off",
    });
  });

  it("prend la version suivante quand le dépôt l'a écrite", () => {
    const settings = opened();
    settings.persistedAsNextVersion();
    expect(settings.version).toBe(1);
  });
});

describe("la procédure de prélèvement", () => {
  it("naît complète, se choisit, et ne dit rien quand elle ne change pas", () => {
    const settings = EntityCollectionSettings.openFor("le1");
    expect(settings.procedureMode).toBe("complete");
    expect(settings.chooseProcedure("complete", [])).toBe(false);
    expect(settings.chooseProcedure("simplified", [])).toBe(true);
    expect(settings.toPersistence().procedureMode).toBe("simplified");
  });

  it("refuse de changer tant qu'un fichier téléchargé attend, et le nomme", () => {
    const settings = EntityCollectionSettings.openFor("le1");
    expect(() => settings.chooseProcedure("simplified", ["B2B de novembre"])).toThrow(
      /B2B de novembre/u,
    );
    expect(settings.procedureMode).toBe("complete");
  });

  it("une valeur inconnue en base ne se relit pas", () => {
    const snapshot = EntityCollectionSettings.openFor("le1").toPersistence();
    expect(() =>
      EntityCollectionSettings.reconstitute({ ...snapshot, procedureMode: "autre" }),
    ).toThrow(/Procédure de prélèvement/u);
  });
});
