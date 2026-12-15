import { settleInLanes } from "../settle-in-lanes.js";

/** Rend la main `turns` fois : un geste plus long qu'un autre, sans minuterie. */
async function yields(turns: number): Promise<void> {
  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
  }
}

describe("settleInLanes", () => {
  it("rend les résultats dans l'ordre reçu, même quand les premiers finissent les derniers", async () => {
    const results = await settleInLanes([9, 1, 5], 3, async (turns) => {
      await yields(turns);
      return turns;
    });
    expect(results).toEqual([9, 1, 5]);
  });

  it("ne dépasse jamais le nombre de files, et les occupe toutes", async () => {
    let running = 0;
    let peak = 0;
    await settleInLanes([1, 2, 3, 4, 5, 6, 7], 3, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await yields(3);
      running -= 1;
    });
    expect(peak).toBe(3);
  });

  it("une erreur arrête les suivants, attend ceux en vol, puis remonte", async () => {
    const started: string[] = [];
    const finished: string[] = [];
    const failure = new Error("panne");
    const run = settleInLanes(["panne", "lent", "jamais"], 2, async (name) => {
      started.push(name);
      if (name === "panne") {
        throw failure;
      }
      await yields(10);
      finished.push(name);
    });
    await expect(run).rejects.toBe(failure);
    expect(started).toEqual(["panne", "lent"]);
    expect(finished).toEqual(["lent"]);
  });

  it("rien à faire : rend une liste vide sans rien appeler", async () => {
    const called: string[] = [];
    const nothing: readonly string[] = [];
    await expect(
      settleInLanes(nothing, 3, (item) => Promise.resolve(called.push(item))),
    ).resolves.toEqual([]);
    expect(called).toEqual([]);
  });
});
