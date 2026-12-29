import {
  ORDERING_GRID_COLUMNS,
  ORDERING_GRID_ROWS,
  orderingGridOf,
  type OrderingGridInputs,
  type OrderingGridReason,
} from "../ordering-grid.values.js";

/**
 * La grille « Qui commande »
 * (`documentation/commandes/passation/qui-commande.md`, § 1) :
 * chaque réglage fermé tour à tour, et la case qu'il ferme ; les règles du
 * code ; un réglage non lu ; un point sur plusieurs.
 */

const TODAY = "2026-11-29";

const OPENING = {
  ordersOpenToB2b: true,
  ordersOpenToB2c: true,
  firstServiceDayB2b: null,
  firstServiceDayB2c: null,
};

const OPEN: OrderingGridInputs = {
  opening: OPENING,
  delivery: { openToB2b: true, openToB2c: true },
  sameDay: { sameDayPublicAllowed: true, sameDayProAllowed: true, sameDayProOnline: true },
  points: [
    { id: "centre", label: "Centre", immediateWithoutStock: false },
    { id: "atelier", label: "Atelier", immediateWithoutStock: false },
  ],
  pointId: null,
  today: TODAY,
};

function grid(change: Partial<OrderingGridInputs> = {}) {
  return orderingGridOf({ ...OPEN, ...change });
}

function kinds(reasons: readonly OrderingGridReason[]): readonly string[] {
  return reasons.map((reason) => `${reason.kind}:${reason.effect}`);
}

describe("orderingGridOf — tout ouvert", () => {
  const all = grid();

  it("ouvre la commande programmée à toutes les saisies", () => {
    for (const column of ORDERING_GRID_COLUMNS) {
      expect(all.scheduled_pickup[column].state).toBe("open");
    }
  });

  it("livre un particulier noté par l'équipe, sauf une commande à payer au retrait", () => {
    const cell = all.scheduled_delivery.particular_staff;

    expect(cell.state).toBe("conditional");
    expect(kinds(cell.reasons)).toEqual(["delivery:opens", "shop_till_pickup_only:conditions"]);
  });

  it("n'offre jamais la vitrine au particulier noté par l'équipe", () => {
    expect(all.today_shelf.particular_staff.state).toBe("code");
  });

  it("met la vitrine et la commande du jour sous condition : stock, créneau, heure limite", () => {
    expect(all.today_shelf.particular_online.state).toBe("conditional");
    expect(all.today_shelf.pro_commercial.state).toBe("conditional");
    expect(all.today_made.pro_online.state).toBe("conditional");
  });

  it("ne donne une case au panier récurrent que sous « Pro en ligne »", () => {
    expect(all.recurring.pro_online.state).toBe("open");
    for (const column of ORDERING_GRID_COLUMNS.filter((c) => c !== "pro_online")) {
      expect(all.recurring[column].state).toBe("none");
    }
  });
});

describe("orderingGridOf — chaque réglage fermé tour à tour", () => {
  it("① fermé aux particuliers ferme le particulier en ligne, pas l'équipe", () => {
    const closed = grid({
      opening: { ...OPENING, ordersOpenToB2c: false },
    });

    expect(closed.scheduled_pickup.particular_online.state).toBe("closed");
    expect(closed.scheduled_pickup.particular_staff.state).toBe("open");
    expect(closed.scheduled_pickup.pro_online.state).toBe("open");
  });

  it("① fermé aux pros ferme le pro en ligne et son panier récurrent, pas le commercial", () => {
    const closed = grid({ opening: { ...OPENING, ordersOpenToB2b: false } });

    expect(closed.scheduled_pickup.pro_online.state).toBe("closed");
    expect(closed.recurring.pro_online.state).toBe("closed");
    expect(closed.scheduled_pickup.pro_commercial.state).toBe("open");
  });

  it("② à venir met le client en ligne sous condition, avec sa date ; passé, il ne compte plus", () => {
    const ahead = grid({ opening: { ...OPENING, firstServiceDayB2c: "2026-12-01" } });
    const past = grid({ opening: { ...OPENING, firstServiceDayB2c: "2026-11-01" } });

    expect(ahead.scheduled_pickup.particular_online.state).toBe("conditional");
    expect(ahead.scheduled_pickup.particular_online.reasons).toContainEqual({
      kind: "first_service_day",
      effect: "conditions",
      day: "2026-12-01",
    });
    expect(ahead.scheduled_pickup.particular_staff.state).toBe("open");
    expect(past.scheduled_pickup.particular_online.state).toBe("open");
  });

  it("④ fermé aux particuliers ferme leur livraison, à l'équipe aussi tant qu'elle n'a pas la sienne", () => {
    const closed = grid({ delivery: { openToB2b: true, openToB2c: false } });

    expect(closed.scheduled_delivery.particular_online.state).toBe("closed");
    expect(kinds(closed.scheduled_delivery.particular_staff.reasons)).toEqual(["delivery:closes"]);
    expect(closed.scheduled_delivery.pro_commercial.state).toBe("open");
  });

  it("④ ouvert à l'équipe seule laisse la livraison fermée au particulier en ligne", () => {
    const staffOnly = grid({
      delivery: { openToB2b: true, openToB2c: false, openToB2cStaff: true },
    });

    expect(staffOnly.scheduled_delivery.particular_online.state).toBe("closed");
    expect(staffOnly.scheduled_delivery.particular_staff.state).toBe("conditional");
  });

  it("④ fermé aux pros ferme la livraison de l'équipe aussi : elle y est tenue", () => {
    const closed = grid({ delivery: { openToB2b: false, openToB2c: true } });

    expect(closed.scheduled_delivery.pro_online.state).toBe("closed");
    expect(closed.scheduled_delivery.pro_commercial.state).toBe("closed");
    expect(closed.scheduled_delivery.pro_counter.state).toBe("closed");
  });

  it("⑤ un point sur deux fermé aux particuliers met leur retrait sous condition et le nomme", () => {
    const partial = grid({
      points: [
        { id: "centre", label: "Centre", immediateWithoutStock: false },
        {
          id: "atelier",
          label: "Atelier",
          pickupAudiences: { b2b: true, b2c: false },
          immediateWithoutStock: false,
        },
      ],
    });
    const cell = partial.scheduled_pickup.particular_staff;

    expect(cell.state).toBe("conditional");
    expect(cell.reasons).toContainEqual({
      kind: "pickup_points",
      effect: "conditions",
      open: 1,
      total: 2,
      closedLabels: ["Atelier"],
    });
  });

  it("⑤ regardé sur le seul point fermé, la case est fermée", () => {
    const one = grid({
      points: [
        { id: "centre", label: "Centre", immediateWithoutStock: false },
        {
          id: "atelier",
          label: "Atelier",
          pickupAudiences: { b2b: true, b2c: false },
          immediateWithoutStock: false,
        },
      ],
      pointId: "atelier",
    });

    expect(one.scheduled_pickup.particular_online.state).toBe("closed");
    expect(one.scheduled_pickup.pro_online.state).toBe("open");
  });

  it("⑥ « pros en ligne » coupé ferme le pro en ligne aujourd'hui, pas le commercial", () => {
    const closed = grid({
      sameDay: { sameDayPublicAllowed: true, sameDayProAllowed: true, sameDayProOnline: false },
    });

    expect(closed.today_shelf.pro_online.state).toBe("closed");
    expect(closed.today_made.pro_online.state).toBe("closed");
    expect(closed.today_shelf.pro_commercial.state).toBe("conditional");
    expect(closed.today_made.pro_commercial.state).toBe("conditional");
  });

  it("⑥ « pros » coupé ferme la commande du jour à produire de toute l'équipe, particulier compris", () => {
    const closed = grid({
      sameDay: { sameDayPublicAllowed: true, sameDayProAllowed: false, sameDayProOnline: true },
    });

    expect(closed.today_made.pro_commercial.state).toBe("closed");
    expect(closed.today_made.pro_counter.state).toBe("closed");
    // La saisie particulier passe par la porte `counter` : ⑥ « pros » la retient.
    expect(closed.today_made.particular_staff.state).toBe("closed");
    expect(closed.today_made.particular_online.state).toBe("conditional");
  });

  it("⑥ ne ferme jamais la vitrine de l'équipe : elle ne dépend d'aucun réglage du jour même", () => {
    const closed = grid({
      sameDay: { sameDayPublicAllowed: false, sameDayProAllowed: false, sameDayProOnline: false },
    });

    expect(closed.today_shelf.pro_commercial.state).toBe("conditional");
    expect(closed.today_shelf.pro_counter.state).toBe("conditional");
    expect(closed.today_shelf.particular_online.state).toBe("closed");
  });

  it("⑧ sur un point sur deux élargit les saisies de l'équipe, pas le client en ligne", () => {
    const wide = grid({
      points: [
        { id: "centre", label: "Centre", immediateWithoutStock: true },
        { id: "atelier", label: "Atelier", immediateWithoutStock: false },
      ],
    });

    expect(wide.today_shelf.pro_counter.reasons).toContainEqual({
      kind: "counter_without_stock",
      effect: "conditions",
      open: 1,
      total: 2,
    });
    expect(kinds(wide.today_shelf.pro_commercial.reasons)).toContain(
      "counter_without_stock:conditions",
    );
    expect(kinds(wide.today_shelf.pro_online.reasons)).not.toContain(
      "counter_without_stock:conditions",
    );
  });

  it("le panier récurrent reste ouvert par le retrait quand la livraison est fermée aux pros", () => {
    const pickupOnly = grid({ delivery: { openToB2b: false, openToB2c: true } });

    expect(pickupOnly.recurring.pro_online.state).toBe("open");
    expect(kinds(pickupOnly.recurring.pro_online.reasons)).not.toContain("delivery:closes");
  });

  it("le panier récurrent se ferme quand ni la livraison ni le retrait ne servent les pros", () => {
    const none = grid({
      delivery: { openToB2b: false, openToB2c: true },
      points: [
        {
          id: "centre",
          label: "Centre",
          pickupAudiences: { b2b: false, b2c: true },
          immediateWithoutStock: false,
        },
      ],
    });

    expect(none.recurring.pro_online.state).toBe("closed");
  });
});

describe("orderingGridOf — un réglage non lu ne se dit jamais fermé", () => {
  it("l'ouverture non lue rend « non lu » au client en ligne, rien à l'équipe", () => {
    const unread = grid({ opening: null });

    expect(unread.scheduled_pickup.particular_online.state).toBe("unread");
    expect(unread.scheduled_pickup.pro_commercial.state).toBe("open");
  });

  it("les points non lus rendent « non lu » à toute case de retrait", () => {
    const unread = grid({ points: null });

    for (const column of ORDERING_GRID_COLUMNS) {
      expect(unread.scheduled_pickup[column].state).toBe("unread");
    }
  });

  it("la sélection du jour même restreint les particuliers en ligne, eux seuls", () => {
    const limited = grid({
      sameDay: {
        sameDayPublicAllowed: true,
        sameDayProAllowed: true,
        sameDayProOnline: true,
        sameDayPublicSelection: { operationKeys: ["galette"], skus: [] },
      },
    });
    const kinds = (column: "particular_online" | "pro_online") =>
      limited.today_shelf[column].reasons.map((reason) => reason.kind);
    expect(kinds("particular_online")).toContain("same_day_selection");
    expect(kinds("pro_online")).not.toContain("same_day_selection");
    expect(limited.today_made.particular_online.state).toBe("conditional");
  });

  it("le jour même non lu rend « non lu » à la commande du jour, pas à la vitrine de l'équipe", () => {
    const unread = grid({ sameDay: null });

    expect(unread.today_made.pro_commercial.state).toBe("unread");
    expect(unread.today_shelf.pro_commercial.state).toBe("conditional");
  });

  it("chaque ligne a ses cinq colonnes", () => {
    const all = grid();
    for (const row of ORDERING_GRID_ROWS) {
      expect(Object.keys(all[row])).toEqual([...ORDERING_GRID_COLUMNS]);
    }
  });
});

describe("orderingGridOf — pour un client précis", () => {
  const PRO = {
    kind: "company" as const,
    audience: "b2b" as const,
    ordersOpen: true,
    canOrder: true,
    firstServiceDay: null,
    publicPayer: false,
  };

  it("ne garde que les colonnes de sa famille", () => {
    const forPro = grid({ client: PRO });

    expect(forPro.scheduled_pickup.particular_online.state).toBe("none");
    expect(forPro.scheduled_pickup.particular_staff.state).toBe("none");
    expect(forPro.scheduled_pickup.pro_online.state).toBe("open");
  });

  it("une exemption ouvre au client ce que ① ferme à sa clientèle, et le dit", () => {
    const exempted = grid({
      opening: { ...OPENING, ordersOpenToB2b: false },
      client: { ...PRO, ordersOpen: false, canOrder: true },
    });

    expect(exempted.scheduled_pickup.pro_online.state).toBe("open");
    expect(kinds(exempted.scheduled_pickup.pro_online.reasons)).toContain("exemption:opens");
  });

  it("sans exemption, ① fermé le ferme, quoi que dise le réglage lu", () => {
    const closed = grid({ client: { ...PRO, ordersOpen: false, canOrder: false } });

    expect(closed.scheduled_pickup.pro_online.state).toBe("closed");
    expect(closed.scheduled_pickup.pro_commercial.state).toBe("open");
  });

  it("une société que la passation sert en particulier se juge à leur clientèle", () => {
    const pending = grid({
      delivery: { openToB2b: true, openToB2c: false },
      client: { ...PRO, audience: "b2c" },
    });

    expect(pending.scheduled_delivery.pro_commercial.state).toBe("closed");
  });

  it("un payeur public n'a pas de panier récurrent : règle du code", () => {
    const publicPayer = grid({ client: { ...PRO, publicPayer: true } });

    expect(publicPayer.recurring.pro_online.state).toBe("code");
    expect(kinds(publicPayer.recurring.pro_online.reasons)).toEqual(["public_payer:closes"]);
  });

  it("son premier jour à venir le met sous condition, avec sa date", () => {
    const later = grid({ client: { ...PRO, firstServiceDay: "2026-12-05" } });

    expect(later.scheduled_pickup.pro_online.reasons).toContainEqual({
      kind: "first_service_day",
      effect: "conditions",
      day: "2026-12-05",
    });
  });
});
