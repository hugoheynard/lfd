import {
  AlwaysGreenRoundMemory,
  FULL_ROUND_AT_LEAST_EVERY_MS,
} from "../always-green-round-memory.js";

/** La mémoire du passage du toujours vert : se reposer seulement si rien ne peut avoir changé. */
const DAY = "2030-03-12";
const AT = new Date(Date.UTC(2030, 2, 12, 9, 0));
const plus = (ms: number): Date => new Date(AT.getTime() + ms);
const MINUTE = 60_000;

function remembered(nextDue: Date | null): AlwaysGreenRoundMemory {
  const memory = new AlwaysGreenRoundMemory();
  memory.remember(DAY, { version: 3, at: AT, nextDue, arrested: true });
  return memory;
}

describe("AlwaysGreenRoundMemory", () => {
  it("ne sait rien : ne se repose pas", () => {
    expect(new AlwaysGreenRoundMemory().restingOn(DAY, 3, plus(MINUTE))).toBeNull();
  });

  it("même numéro, aucune échéance, avant le filet : se repose", () => {
    expect(remembered(null).restingOn(DAY, 3, plus(MINUTE))).toMatchObject({ arrested: true });
  });

  it("un autre numéro : ne se repose pas", () => {
    expect(remembered(null).restingOn(DAY, 4, plus(MINUTE))).toBeNull();
  });

  it("une échéance atteinte : ne se repose pas ; pas encore atteinte : se repose", () => {
    const memory = remembered(plus(10 * MINUTE));
    expect(memory.restingOn(DAY, 3, plus(10 * MINUTE))).toBeNull();
    expect(memory.restingOn(DAY, 3, plus(9 * MINUTE))).not.toBeNull();
  });

  it("le filet atteint : ne se repose pas", () => {
    expect(remembered(null).restingOn(DAY, 3, plus(FULL_ROUND_AT_LEAST_EVERY_MS))).toBeNull();
  });

  it("oublie les journées qui ne sont plus servies", () => {
    const memory = remembered(null);
    memory.keepOnly(["2030-03-13"]);
    expect(memory.restingOn(DAY, 3, plus(MINUTE))).toBeNull();
  });
});
