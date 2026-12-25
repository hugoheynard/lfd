import { CarnetCrates } from "../carnet-crates.js";
import { sourcedDayOrderOf, type DayOrderRow } from "../prisma-day-orders.source.js";

/** Une commande de retrait, sans société, sans adresse ni consigne. */
const ROW: DayOrderRow = {
  id: "ord_1",
  orderNumber: "LFD-0001",
  fulfillmentMethod: "pickup",
  fulfillment: null,
  pickupAddress: null,
  deliveryAddressSnapshot: null,
  note: "",
  externalOrderNumber: null,
  companyId: null,
  deliveryAddress: null,
  fromSubscriptionId: null,
  placedByStaffId: null,
  clientele: "public",
  placedOffPlan: false,
  settlementVenue: "shop_till",
  thirdPartyAppName: null,
  thirdPartyOrderReference: null,
  paymentStatus: "not_required",
  totalCents: 1200,
  offerNature: null,
  intendedSettlement: null,
  company: null,
  placedBy: {
    firstName: "Jeanne",
    lastName: "Roux",
    email: "jeanne@exemple.fr",
    phone: "06 12 34 56 78",
  },
  gift: null,
  lines: [
    {
      sku: "VIE-001",
      productNameSnapshot: "Croissant",
      quantity: 4,
      saleUnit: "piece",
      madeToOrder: null,
      options: [],
    },
  ],
};

describe("sourcedDayOrderOf — « hors plan » servi au fournil", () => {
  it("une commande reçue hors plan par l'équipe se sert `offPlan: true`", () => {
    expect(sourcedDayOrderOf({ ...ROW, placedOffPlan: true }).order.offPlan).toBe(true);
  });

  it("une commande reçue dans le plan se sert `offPlan: false` — le commerce le sait toujours", () => {
    expect(sourcedDayOrderOf(ROW).order.offPlan).toBe(false);
  });
});

describe("sourcedDayOrderOf — la récupération de contenant figée au bon", () => {
  const CRATE = {
    cratePickupMode: "slot",
    cratePickupTime: "14:00",
    cratePickupEnd: "16:00",
    cratePickupDay: "next_day",
  };

  it("une livraison recopie celle de son adresse", () => {
    const sourced = sourcedDayOrderOf({
      ...ROW,
      fulfillmentMethod: "delivery",
      deliveryAddress: CRATE,
    });
    expect(sourced.order.sheetDetails?.crate).toEqual({
      mode: "slot",
      pickupTime: "14:00",
      pickupEnd: "16:00",
      pickupDay: "next_day",
    });
  });

  it("une adresse sans contenant n'en fige aucune", () => {
    const sourced = sourcedDayOrderOf({
      ...ROW,
      fulfillmentMethod: "delivery",
      deliveryAddress: {
        cratePickupMode: null,
        cratePickupTime: null,
        cratePickupEnd: null,
        cratePickupDay: null,
      },
    });
    expect(sourced.order.sheetDetails?.crate).toBeNull();
  });

  it("un retrait n'en porte jamais, même rattaché à une adresse qui en a une", () => {
    expect(
      sourcedDayOrderOf({ ...ROW, deliveryAddress: CRATE }).order.sheetDetails?.crate,
    ).toBeNull();
  });
});

/**
 * Une livraison passée sans personne (panier récurrent, colonne planifiée)
 * recopie l'adresse sans s'y rattacher : la consigne se retrouve au carnet de
 * sa société, par les lignes postales.
 */
describe("sourcedDayOrderOf — la récupération de contenant d'une livraison sans adresse rattachée", () => {
  const SNAPSHOT = {
    label: "Siège",
    ligne1: "3 rue du Four",
    ligne2: "",
    codePostal: "73320",
    ville: "Tignes",
    pays: "FR",
  };
  const RECURRING: DayOrderRow = {
    ...ROW,
    fulfillmentMethod: "delivery",
    companyId: "cmp_1",
    deliveryAddress: null,
    deliveryAddressSnapshot: SNAPSHOT,
  };
  const CARNET_ROW = {
    companyId: "cmp_1",
    ligne1: "3 Rue du Four ",
    codePostal: "73320",
    ville: "TIGNES",
    cratePickupMode: "deadline",
    cratePickupTime: "18:00",
    cratePickupEnd: null,
    cratePickupDay: "same_day",
  };

  it("retrouve la consigne de l'adresse du carnet aux mêmes lignes, sans casse ni espaces", () => {
    const sourced = sourcedDayOrderOf(RECURRING, new CarnetCrates([CARNET_ROW]));
    expect(sourced.order.sheetDetails?.crate).toEqual({
      mode: "deadline",
      pickupTime: "18:00",
      pickupEnd: null,
      pickupDay: "same_day",
    });
  });

  it("deux adresses du carnet aux mêmes lignes : aucune consigne plutôt qu'une devinée", () => {
    const other = { ...CARNET_ROW, cratePickupMode: "fixed", cratePickupTime: "09:00" };
    const sourced = sourcedDayOrderOf(RECURRING, new CarnetCrates([CARNET_ROW, other]));
    expect(sourced.order.sheetDetails?.crate).toBeNull();
  });

  it("ne lit jamais le carnet d'une autre société", () => {
    const elsewhere = { ...CARNET_ROW, companyId: "cmp_2" };
    const sourced = sourcedDayOrderOf(RECURRING, new CarnetCrates([elsewhere]));
    expect(sourced.order.sheetDetails?.crate).toBeNull();
  });
});

describe("sourcedDayOrderOf — le téléphone et le règlement du tableau des retraits", () => {
  it("un particulier sans contact convenu fige le téléphone de l'acheteur", () => {
    expect(sourcedDayOrderOf(ROW).order.sheetDetails?.customerPhone).toBe("06 12 34 56 78");
  });

  it('un particulier sans téléphone fige `""`, jamais un numéro inventé', () => {
    const row = { ...ROW, placedBy: { ...ROW.placedBy, phone: "" } };
    expect(sourcedDayOrderOf(row).order.sheetDetails?.customerPhone).toBe("");
  });

  it("une commande à régler à la boutique fige « À régler »", () => {
    expect(sourcedDayOrderOf(ROW).order.sheetDetails?.settlement).toEqual({
      kind: "to_collect",
      label: "À régler",
    });
  });

  it("une application tierce fige son nom et sa référence", () => {
    const row: DayOrderRow = {
      ...ROW,
      settlementVenue: "third_party_app",
      thirdPartyAppName: "Weezevent",
      thirdPartyOrderReference: "8841",
    };
    expect(sourcedDayOrderOf(row).order.sheetDetails?.settlement).toEqual({
      kind: "prepaid",
      label: "Prépayé Weezevent n° 8841",
    });
  });

  it("une commande payée par carte fige « Payé en ligne »", () => {
    const row: DayOrderRow = { ...ROW, settlementVenue: null, paymentStatus: "paid" };
    expect(sourcedDayOrderOf(row).order.sheetDetails?.settlement).toEqual({
      kind: "online",
      label: "Payé en ligne",
    });
  });
});
