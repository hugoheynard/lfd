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
  deliveryAddress: null,
  fromSubscriptionId: null,
  placedByStaffId: null,
  clientele: "public",
  placedOffPlan: false,
  company: null,
  placedBy: { firstName: "Jeanne", lastName: "Roux", email: "jeanne@exemple.fr" },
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
