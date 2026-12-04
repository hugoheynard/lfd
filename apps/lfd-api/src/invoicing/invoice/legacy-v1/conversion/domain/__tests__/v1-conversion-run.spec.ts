import {
  V1ConversionCalendarUnreachableError,
  V1ConversionClosedError,
  V1ConversionForbiddenWindowError,
  V1ConversionNoCleanDryRunError,
  V1ConversionTooLargeError,
} from "../v1-conversion-errors.js";
import {
  type IssuanceVerdict,
  V1_CONVERSION_MAX_PIECES,
  V1_CONVERSION_OPENING_MS,
  V1ConversionRun,
  type V1ReportRow,
} from "../v1-conversion-run.js";

/** Les instants ne sont comparés qu'entre eux : aucune horloge n'est lue. */
const AT = new Date("2027-01-15T10:00:00.000Z");
const LATER = new Date(AT.getTime() + 60_000);
const PERMITTED: IssuanceVerdict = { kind: "known", forbiddenUntil: null };

function row(number: string, level: V1ReportRow["level"]): V1ReportRow {
  return {
    invoiceId: `id-${number}`,
    number,
    level,
    logoChanged: false,
    firstDifference: level === "non_prouvee" ? "texte" : null,
    differingImages: 0,
  };
}

function openedWithCleanDryRun(pieces = 2): V1ConversionRun {
  const run = V1ConversionRun.blank();
  run.open(AT, "fiche-hugo");
  run.recordDryRun(
    AT,
    Array.from({ length: pieces }, (_, index) => row(`FA-${String(index)}`, "sha")),
    12,
  );
  return run;
}

describe("V1ConversionRun — l'interrupteur", () => {
  it("s'ouvre pour deux heures, et se referme seul", () => {
    const run = V1ConversionRun.blank();

    const until = run.open(AT, "fiche-hugo");

    expect(until.getTime() - AT.getTime()).toBe(V1_CONVERSION_OPENING_MS);
    expect(run.isOpenAt(LATER)).toBe(true);
    expect(run.isOpenAt(until)).toBe(false);
    expect(run.snapshot().openedBy).toBe("fiche-hugo");
  });

  it("efface l'essai précédent à l'ouverture", () => {
    const run = openedWithCleanDryRun();

    run.open(LATER, "fiche-hugo");

    expect(run.snapshot().dryRun).toBeNull();
  });
});

describe("V1ConversionRun — l'essai", () => {
  it("pose clean et pieces lui-même, depuis le rapport", () => {
    const run = V1ConversionRun.blank();

    run.recordDryRun(AT, [row("FA-1", "sha"), row("FA-2", "non_prouvee")], 40);

    expect(run.snapshot().dryRun).toMatchObject({ clean: false, pieces: 2, durationMs: 40 });
  });

  it("refuse au-delà du plafond", () => {
    expect(() => V1ConversionRun.assertDryRunSize(V1_CONVERSION_MAX_PIECES + 1)).toThrow(
      V1ConversionTooLargeError,
    );
    expect(() => V1ConversionRun.assertDryRunSize(V1_CONVERSION_MAX_PIECES)).not.toThrow();
  });

  it("une pièce non prouvée à la conversion efface la propreté de l'essai", () => {
    const run = openedWithCleanDryRun();

    run.invalidateDryRun();

    expect(run.snapshot().dryRun?.clean).toBe(false);
  });
});

describe("V1ConversionRun — les refus de la conversion, dans l'ordre", () => {
  it("fermée : refusée, avant même le calendrier", () => {
    const run = V1ConversionRun.blank();

    expect(() => run.assertConvertible(AT, { kind: "unreachable" }, 0)).toThrow(
      V1ConversionClosedError,
    );
  });

  it("commerce muet : refusée", () => {
    expect(() =>
      openedWithCleanDryRun().assertConvertible(LATER, { kind: "unreachable" }, 2),
    ).toThrow(V1ConversionCalendarUnreachableError);
  });

  it("émission en cours : refusée avec l'heure de réouverture", () => {
    const until = new Date(LATER.getTime() + 3_600_000);

    expect(() =>
      openedWithCleanDryRun().assertConvertible(LATER, { kind: "known", forbiddenUntil: until }, 2),
    ).toThrow(V1ConversionForbiddenWindowError);
  });

  it("sans essai depuis l'ouverture : refusée", () => {
    const run = V1ConversionRun.blank();
    run.open(AT, "fiche-hugo");

    expect(() => run.assertConvertible(LATER, PERMITTED, 2)).toThrow(
      V1ConversionNoCleanDryRunError,
    );
  });

  it("essai non propre : refusée", () => {
    const run = V1ConversionRun.blank();
    run.open(AT, "fiche-hugo");
    run.recordDryRun(AT, [row("FA-1", "non_prouvee")], 1);

    expect(() => run.assertConvertible(LATER, PERMITTED, 1)).toThrow(
      V1ConversionNoCleanDryRunError,
    );
  });

  it("un nombre de pièces v1 différent de l'essai : refusée", () => {
    expect(() => openedWithCleanDryRun(2).assertConvertible(LATER, PERMITTED, 3)).toThrow(
      V1ConversionNoCleanDryRunError,
    );
  });

  it("ouverte, permise, essai propre sur le même nombre : admise", () => {
    expect(() => openedWithCleanDryRun(2).assertConvertible(LATER, PERMITTED, 2)).not.toThrow();
  });
});
