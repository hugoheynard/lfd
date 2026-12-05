import { runWithRequestContext } from "../../context/request-context.store.js";
import { PrismaWriteSignal, readingStamps } from "../prisma-write-signal.js";

const NOW = new Date(0);

describe("PrismaWriteSignal", () => {
  it.each([
    "create",
    "createMany",
    "update",
    "updateMany",
    "upsert",
    "delete",
    "deleteMany",
    "$executeRaw",
    "$executeRawUnsafe",
    "$queryRaw",
    "$queryRawUnsafe",
  ])("tient « %s » pour une écriture", (operation) => {
    expect(PrismaWriteSignal.writes(operation)).toBe(true);
  });

  it.each(["findUnique", "findFirst", "findMany", "count", "aggregate", "groupBy"])(
    "tient « %s » pour une lecture",
    (operation) => {
      expect(PrismaWriteSignal.writes(operation)).toBe(false);
    },
  );

  it("ne compte pas la lecture des estampilles elle-même", async () => {
    await readingStamps(() => {
      expect(PrismaWriteSignal.writes("$queryRaw")).toBe(false);
      return Promise.resolve();
    });
  });

  /**
   * Régression : `$queryRaw` est une promesse paresseuse, qui ne part qu'à son
   * premier `then` ; rendue sans être attendue, la lecture des estampilles
   * partait hors du marquage et comptait comme une écriture (trois lectures
   * d'estampille pour un devis au lieu d'une, budget e2e dépassé).
   */
  it("ne compte pas une lecture d'estampille paresseuse, qui ne part qu'au then", async () => {
    let seenAsWrite: boolean | null = null;
    const lazy: PromiseLike<string> = {
      then(onFulfilled, onRejected) {
        seenAsWrite = PrismaWriteSignal.writes("$queryRaw");
        return Promise.resolve("ok").then(onFulfilled, onRejected);
      },
    };

    await readingStamps(() => lazy);

    expect(seenAsWrite).toBe(false);
  });

  it("compte les écritures par requête, et rien hors requête", () => {
    const signal = new PrismaWriteSignal();
    signal.note();
    expect(signal.writesInRequest()).toBeNull();
    runWithRequestContext({ now: NOW, traceId: "a" }, () => {
      expect(signal.writesInRequest()).toBe(0);
      signal.note();
      signal.note();
      expect(signal.writesInRequest()).toBe(2);
    });
    runWithRequestContext({ now: NOW, traceId: "b" }, () => {
      expect(signal.writesInRequest()).toBe(0);
    });
  });
});
