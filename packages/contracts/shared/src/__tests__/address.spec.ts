import {
  deliveryAddressPayloadSchema,
  deliverySlotSchema,
  fulfillmentWindowSchema,
  preferredSlotsSchema,
  gpsPointSchema,
} from "../address.js";
import { pickupOpeningSchema } from "../pickup.js";

describe("contrat des créneaux de livraison", () => {
  it("accepte un créneau bien ordonné", () => {
    expect(deliverySlotSchema.safeParse({ start: "07:00", end: "09:00" }).success).toBe(true);
  });

  it("refuse un créneau à l'envers (fin ≤ début)", () => {
    expect(deliverySlotSchema.safeParse({ start: "09:00", end: "07:00" }).success).toBe(false);
    expect(deliverySlotSchema.safeParse({ start: "08:00", end: "08:00" }).success).toBe(false);
  });

  it("refuse une heure mal formée", () => {
    expect(deliverySlotSchema.safeParse({ start: "7h", end: "09:00" }).success).toBe(false);
    expect(deliverySlotSchema.safeParse({ start: "24:00", end: "25:00" }).success).toBe(false);
  });

  it("discrimine everyday vs perDay sur `mode`", () => {
    expect(preferredSlotsSchema.safeParse({ mode: "everyday", slots: [] }).success).toBe(true);
    expect(
      preferredSlotsSchema.safeParse({
        mode: "perDay",
        byDay: {
          mon: [{ start: "06:30", end: "08:00" }],
          tue: null,
          wed: null,
          thu: null,
          fri: null,
          sat: null,
          sun: null,
        },
      }).success,
    ).toBe(true);
    // `everyday` ne doit pas accepter la forme `perDay`.
    expect(preferredSlotsSchema.safeParse({ mode: "everyday", byDay: {} }).success).toBe(false);
  });
});

describe("contrat du point GPS", () => {
  it("accepte des coordonnées dans les bornes", () => {
    expect(gpsPointSchema.safeParse({ lat: 48.8566, lng: 2.3522 }).success).toBe(true);
  });

  it("refuse hors bornes", () => {
    expect(gpsPointSchema.safeParse({ lat: 91, lng: 0 }).success).toBe(false);
    expect(gpsPointSchema.safeParse({ lat: 0, lng: 181 }).success).toBe(false);
  });
});

describe("contrat d'une adresse de livraison", () => {
  it("applique les défauts (label, ligne2, isDefault, note)", () => {
    const parsed = deliveryAddressPayloadSchema.parse({
      ligne1: "18 rue des Archives",
      codePostal: "75004",
      ville: "Paris",
      pays: "France",
      specs: { slotList: { mode: "everyday", slots: [] }, deliveryContact: null, gps: null },
    });
    expect(parsed.label).toBe("");
    expect(parsed.ligne2).toBe("");
    expect(parsed.isDefault).toBe(false);
    expect(parsed.specs.note).toBe("");
  });

  /** Hugo, 2026-09-14 : une signature suppose quelqu'un sur place pour signer. */
  it("refuse une signature exigée sans contact sur place", () => {
    const result = deliveryAddressPayloadSchema.safeParse({
      ligne1: "18 rue des Archives",
      codePostal: "75004",
      ville: "Paris",
      pays: "France",
      specs: {
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        signatureRequired: true,
      },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["specs", "signatureRequired"]);
  });

  it("accepte une signature exigée avec un contact, et l'absence de signature sans contact", () => {
    const base = {
      ligne1: "18 rue des Archives",
      codePostal: "75004",
      ville: "Paris",
      pays: "France",
    };
    const slotList = { mode: "everyday", slots: [] } as const;
    const withContact = deliveryAddressPayloadSchema.safeParse({
      ...base,
      specs: {
        slotList,
        deliveryContact: { prenom: "Léa", nom: "Martin", telephone: "0600000000" },
        gps: null,
        signatureRequired: true,
      },
    });
    const noSignature = deliveryAddressPayloadSchema.safeParse({
      ...base,
      specs: { slotList, deliveryContact: null, gps: null, signatureRequired: false },
    });
    const inherited = deliveryAddressPayloadSchema.safeParse({
      ...base,
      specs: { slotList, deliveryContact: null, gps: null, signatureRequired: null },
    });
    expect([withContact.success, noSignature.success, inherited.success]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("refuse une adresse sans ligne1", () => {
    const result = deliveryAddressPayloadSchema.safeParse({
      ligne1: "",
      codePostal: "75004",
      ville: "Paris",
      pays: "France",
      specs: { slotList: { mode: "everyday", slots: [] }, deliveryContact: null, gps: null },
    });
    expect(result.success).toBe(false);
  });
});

describe("une heure précise, la fenêtre sans largeur", () => {
  const SEVEN = { start: "07:00", end: "07:00" };

  it("est une fenêtre d'acheminement, mais ni une fenêtre à l'envers ni un créneau inscrit", () => {
    expect(fulfillmentWindowSchema.safeParse(SEVEN).success).toBe(true);
    expect(fulfillmentWindowSchema.safeParse({ start: "08:00", end: "07:00" }).success).toBe(false);
    expect(deliverySlotSchema.safeParse(SEVEN).success).toBe(false);
  });

  it("n'est jamais une heure d'ouverture", () => {
    expect(pickupOpeningSchema.safeParse({ publicOpening: SEVEN }).success).toBe(false);
    expect(pickupOpeningSchema.safeParse({ proPickup: SEVEN }).success).toBe(false);
  });
});
