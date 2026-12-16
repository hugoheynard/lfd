import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { ReservationsMovedError } from "../../../surplus/domain/surplus-errors.js";

const key = (itemRef: string, locationId = "s") => ({ locationId, itemRef, lotRef: "NONE" });
const line = (id: string) => ({ type: "order_line", id });

/** La boutique `s` perd des pièces ; l'en-ligne `o` puis la boutique `b` peuvent servir. */
function world(pieces: { readonly web?: number; readonly other?: number } = {}) {
  const built = statementWorld();
  built.reservations.stock("s", "TEE", 4);
  built.reservations.stock("s", "CAP", 4);
  built.reservations.stock("o", "TEE", pieces.web ?? 0);
  built.reservations.stock("b", "TEE", pieces.other ?? 0, 2);
  built.sources.online();
  built.sources.shop("b");
  built.sources.shop("s");
  const lose = async (count: number) => {
    const foreseen = await built.surplus.foresee([key("TEE")]);
    return built.surplus.cover([{ ...key("TEE"), delta: -count }], foreseen);
  };
  return { ...built, lose };
}

describe("Réacheminer une ligne de commande", () => {
  it("repart du web d'abord, en entier, à la même échéance", async () => {
    const { lose, promise, reservations, outbox } = world({ web: 2, other: 9 });
    const expiresAt = new Date(60_000);
    promise(line("l1"), "s", "TEE", 2, expiresAt);
    const released = await lose(3);
    expect(released).toEqual([
      {
        ...line("l1"),
        name: "la ligne de commande « l1 » (repart de « En ligne »)",
        reroutedTo: "En ligne",
      },
    ]);
    expect(reservations.reservedAt("s", "TEE")).toBe(0);
    expect(reservations.reservedAt("o", "TEE")).toBe(2);
    const moved = [...reservations.rows.values()].find(({ locationId }) => locationId === "o");
    expect(moved).toMatchObject({ holder: line("l1"), expiresAt, state: "live" });
    expect(outbox.facts.map(({ type }) => type)).toEqual(["folie_shop_stock.order_line_rerouted"]);
  });

  it("une boutique garde son stock de sécurité, même pour une commande à sauver", async () => {
    const { lose, promise, reservations, journal } = world({ other: 3 });
    promise(line("l1"), "s", "TEE", 2);
    expect(await lose(4)).toEqual([
      { ...line("l1"), name: "la ligne de commande « l1 » (aucune autre source)" },
    ]);
    expect(reservations.reservedAt("b", "TEE")).toBe(0);
    expect(journal.types()).toEqual(["folie_shop_stock.order_line_unserved"]);
  });

  it("la plus ancienne choisit la première, et deux lignes ne prennent pas la même pièce", async () => {
    const { lose, promise } = world({ web: 1 });
    promise(line("ancienne"), "s", "TEE", 1);
    promise(line("récente"), "s", "TEE", 1);
    const released = await lose(4);
    expect(new Map(released.map(({ id, reroutedTo }) => [id, reroutedTo]))).toEqual(
      new Map([
        ["récente", undefined],
        ["ancienne", "En ligne"],
      ]),
    );
  });

  it("un kit dont un composant manque ailleurs ne repart pas à moitié", async () => {
    const { lose, promise, reservations } = world({ web: 5 });
    promise(line("kit"), "s", "TEE", 2);
    promise(line("kit"), "s", "CAP", 1);
    const [released] = await lose(3);
    expect(released?.reroutedTo).toBeUndefined();
    expect(reservations.reservedAt("o", "TEE")).toBe(0);
    expect(reservations.reservedAt("s", "CAP")).toBe(0);
  });

  it("ni vers une boutique qui n'expédie pas, ni vers celle qui perd ses pièces", async () => {
    const built = world({ other: 9 });
    built.sources.rows.splice(0, 3);
    built.sources.shop("b", 0, { shipping: false });
    built.sources.shop("s", 0);
    built.promise(line("l1"), "s", "TEE", 3);
    expect((await built.lose(2))[0]?.reroutedTo).toBeUndefined();
  });

  it("un panier ou un transfert ne se réachemine pas", async () => {
    const { lose, promise, outbox } = world({ web: 9 });
    promise({ type: "cart", id: "p1" }, "s", "TEE", 4);
    expect(await lose(1)).toEqual([{ type: "cart", id: "p1", name: "« cart p1 »" }]);
    expect(outbox.facts).toEqual([]);
  });

  it("une ligne née pendant le geste le fait refuser : ses autres sources ne sont pas verrouillées", async () => {
    const { surplus, promise, reservations } = world({ web: 9 });
    const foreseen = await surplus.foresee([key("TEE")]);
    promise(line("l1"), "s", "TEE", 4);
    await expect(surplus.cover([{ ...key("TEE"), delta: -1 }], foreseen)).rejects.toThrow(
      ReservationsMovedError,
    );
    expect(reservations.reservedAt("s", "TEE")).toBe(4);
  });

  it("le constat verrouille aussi les sources candidates de la ligne", async () => {
    const { surplus, promise } = world();
    promise(line("l1"), "s", "TEE", 1);
    const { keys } = await surplus.foresee([key("TEE")]);
    expect(keys).toEqual([key("TEE", "s"), key("TEE", "o"), key("TEE", "b")]);
  });
});
