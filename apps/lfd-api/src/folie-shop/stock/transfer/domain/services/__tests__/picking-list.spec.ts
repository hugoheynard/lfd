import { pickingStops } from "../picking-list.js";

const at = (binCode: string, sku: string, quantity: number) => ({
  sku,
  locationId: "w",
  binId: `b-${binCode}`,
  binCode,
  quantity,
});
const line = (sku: string, quantity: number) => ({
  sku,
  quantity,
  received: null,
  lost: null,
  lossReason: null,
});

describe("pickingStops", () => {
  it("vide les adresses dans l'ordre de leur code, triées par adresse puis SKU", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 5), line("CAP", 1)], picks: [] },
      [at("B-1", "TEE", 9), at("A-1", "TEE", 2), at("B-1", "CAP", 4)],
      [],
    );
    expect(stops.map((stop) => [stop.binCode, stop.sku, stop.toPick])).toEqual([
      ["A-1", "TEE", 2],
      ["B-1", "CAP", 1],
      ["B-1", "TEE", 3],
    ]);
  });

  it("ne propose que le reste, sans les pièces déjà prises par ce transfert ni un autre", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 4)], picks: [{ binId: "b-A-1", sku: "TEE", quantity: 1 }] },
      [at("A-1", "TEE", 3), at("B-1", "TEE", 9)],
      [{ binId: "b-A-1", sku: "TEE", quantity: 1 }],
    );
    expect(stops).toMatchObject([
      { binCode: "A-1", picked: 1, toPick: 1 },
      { binCode: "B-1", picked: 0, toPick: 2 },
    ]);
  });

  it("montre ce qui est noté pris à une adresse qui ne tient plus le SKU", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 1)], picks: [{ binId: "gone", sku: "TEE", quantity: 1 }] },
      [],
      [],
    );
    expect(stops).toEqual([{ binId: "gone", binCode: null, sku: "TEE", picked: 1, toPick: 0 }]);
  });
});

describe("pickingStops — les cas limites", () => {
  const ask = (
    sku: string,
    quantity: number,
    picks: { binId: string; quantity: number }[] = [],
  ) => ({
    lines: [line(sku, quantity)],
    picks: picks.map((pick) => ({ ...pick, sku })),
  });
  const shape = (stops: ReturnType<typeof pickingStops>) =>
    stops.map((stop) => [stop.binCode, stop.sku, stop.picked, stop.toPick]);

  it("l'ordre de lecture du stock ne change pas la liste", () => {
    const stock = [
      at("C-1", "TEE", 1),
      at("A-1", "TEE", 1),
      at("B-1", "TEE", 1),
      at("A-1", "CAP", 5),
    ];
    const state = { lines: [line("TEE", 3), line("CAP", 2)], picks: [] };
    const forward = pickingStops(state, stock, []);
    expect(pickingStops(state, [...stock].reverse(), [])).toEqual(forward);
    expect(shape(forward)).toEqual([
      ["A-1", "CAP", 0, 2],
      ["A-1", "TEE", 0, 1],
      ["B-1", "TEE", 0, 1],
      ["C-1", "TEE", 0, 1],
    ]);
  });

  it("propose le reste d'un prélèvement réparti sur plusieurs adresses", () => {
    const stops = pickingStops(
      ask("TEE", 5, [
        { binId: "b-A-1", quantity: 2 },
        { binId: "b-B-1", quantity: 1 },
      ]),
      [at("A-1", "TEE", 2), at("B-1", "TEE", 4), at("C-1", "TEE", 9)],
      [],
    );
    // A-1 est vidée par ce qui y est pris ; le reste (2) vient de B-1, pas de C-1.
    expect(shape(stops)).toEqual([
      ["A-1", "TEE", 2, 0],
      ["B-1", "TEE", 1, 2],
    ]);
  });

  it("une adresse que les autres transferts ont vidée n'est pas proposée, et ne devient jamais négative", () => {
    const stops = pickingStops(
      ask("TEE", 2),
      [at("A-1", "TEE", 2), at("B-1", "TEE", 5)],
      [{ binId: "b-A-1", sku: "TEE", quantity: 3 }],
    );
    expect(shape(stops)).toEqual([["B-1", "TEE", 0, 2]]);
  });

  it("une ligne déjà couverte, ou dépassée, ne propose plus rien", () => {
    const at5 = [{ binId: "b-A-1", quantity: 5 }];
    expect(shape(pickingStops(ask("TEE", 5, at5), [at("A-1", "TEE", 9)], []))).toEqual([
      ["A-1", "TEE", 5, 0],
    ]);
    expect(shape(pickingStops(ask("TEE", 3, at5), [at("A-1", "TEE", 9)], []))).toEqual([
      ["A-1", "TEE", 5, 0],
    ]);
  });

  it("propose moins que demandé quand les adresses ne suffisent pas", () => {
    const stops = pickingStops(ask("TEE", 10), [at("A-1", "TEE", 3), at("B-1", "TEE", 2)], []);
    expect(stops.reduce((sum, stop) => sum + stop.toPick, 0)).toBe(5);
  });

  it("garde visible un SKU pris que le transfert ne demande pas, sans rien proposer pour lui", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 1)], picks: [{ binId: "b-A-1", sku: "MUG", quantity: 2 }] },
      [at("A-1", "TEE", 1), at("A-1", "MUG", 9)],
      [],
    );
    expect(shape(stops)).toEqual([
      ["A-1", "MUG", 2, 0],
      ["A-1", "TEE", 0, 1],
    ]);
  });
});
