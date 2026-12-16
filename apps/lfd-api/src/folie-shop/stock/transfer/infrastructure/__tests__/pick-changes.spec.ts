import { changedPicks } from "../pick-changes.js";

const pick = (sku: string, quantity: number, binId = "b") => ({ binId, sku, quantity });

describe("changedPicks — ce qu'un carton change sur les étagères", () => {
  it("une pièce de plus, de moins, ou retirée", () => {
    const changed = changedPicks(
      { status: "prepared", picks: [pick("SAME", 1), pick("MORE", 1), pick("GONE", 1)] },
      { status: "prepared", picks: [pick("SAME", 1), pick("MORE", 2), pick("NEW", 1)] },
    );
    expect(changed.map(({ sku }) => sku).sort()).toEqual(["GONE", "MORE", "NEW"]);
  });

  it("remettre en brouillon rend tout, préparer de nouveau reprend tout", () => {
    const picks = [pick("TEE", 2), pick("TEE", 1, "c")];
    const [draft, prepared] = [
      { status: "draft", picks } as const,
      { status: "prepared", picks } as const,
    ];
    expect(changedPicks(prepared, draft)).toHaveLength(2);
    expect(changedPicks(draft, prepared)).toHaveLength(2);
    expect(changedPicks(draft, { status: "cancelled", picks })).toEqual([]);
  });
});
