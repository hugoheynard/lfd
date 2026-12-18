import {
  MAX_DOOR_PASSAGES,
  doorChangesQuerySchema,
  doorCounterQuerySchema,
  doorPassagesSchema,
  doorSearchQuerySchema,
} from "../door-payloads.js";

const walkIn = (clientId: string, deviceAt = "2026-03-20T21:12:00.000Z") => ({
  clientId,
  deviceAt,
  kind: "walk_in",
});

const lot = (count: number) => ({
  since: "0",
  passages: Array.from({ length: count }, (_, index) => walkIn(`c${String(index)}`)),
});

describe("le lot de passages — les bornes de la forme (plan-e3, § 7.2)", () => {
  it("un lot vide passe, 500 passe, 501 est refusé", () => {
    expect(doorPassagesSchema.safeParse(lot(0)).success).toBe(true);
    expect(doorPassagesSchema.safeParse(lot(MAX_DOOR_PASSAGES)).success).toBe(true);
    expect(doorPassagesSchema.safeParse(lot(MAX_DOOR_PASSAGES + 1)).success).toBe(false);
  });

  it("l'identifiant du téléphone : 1 à 64 caractères, sans blanc ni accent", () => {
    const accepts = (clientId: string) =>
      doorPassagesSchema.safeParse({ since: "0", passages: [walkIn(clientId)] }).success;
    expect(accepts("a")).toBe(true);
    expect(accepts("a".repeat(64))).toBe(true);
    expect(accepts("a".repeat(65))).toBe(false);
    expect(accepts("")).toBe(false);
    expect(accepts("a b")).toBe(false);
    expect(accepts("é")).toBe(false);
    expect(accepts("a\n")).toBe(false);
  });

  it("l'heure du téléphone : ISO 8601 avec fuseau, jamais un instant qui n'existe pas", () => {
    const accepts = (deviceAt: string) =>
      doorPassagesSchema.safeParse({ since: "0", passages: [walkIn("c1", deviceAt)] }).success;
    expect(accepts("2026-03-20T21:12:00Z")).toBe(true);
    expect(accepts("2026-03-20T22:12:00+01:00")).toBe(true);
    expect(accepts("2026-03-20T21:12:00")).toBe(false);
    expect(accepts("2026-03-20")).toBe(false);
    expect(accepts("")).toBe(false);
    // Un 30 février deviendrait un `Invalid Date` écrit en base : un 500, pas un classement.
    expect(accepts("2026-02-30T21:12:00Z")).toBe(false);
  });

  it("un passage avec billet désigne le QR ou l'identifiant, pas les deux, pas aucun", () => {
    const entry = (extra: object) => ({
      since: "0",
      passages: [
        { clientId: "c1", deviceAt: "2026-03-20T21:12:00Z", kind: "ticket_entry", ...extra },
      ],
    });
    expect(doorPassagesSchema.safeParse(entry({ qr: "x" })).success).toBe(true);
    expect(doorPassagesSchema.safeParse(entry({ ticketId: "t1" })).success).toBe(true);
    expect(doorPassagesSchema.safeParse(entry({})).success).toBe(false);
    expect(doorPassagesSchema.safeParse(entry({ qr: "x", ticketId: "t1" })).success).toBe(false);
    expect(doorPassagesSchema.safeParse(entry({ qr: "" })).success).toBe(false);
    expect(doorPassagesSchema.safeParse(entry({ qr: "x".repeat(512) })).success).toBe(true);
    expect(doorPassagesSchema.safeParse(entry({ qr: "x".repeat(513) })).success).toBe(false);
    expect(doorPassagesSchema.safeParse(entry({ ticketId: "t".repeat(65) })).success).toBe(false);
  });

  it("une sortie ou une entrée sans billet ne porte pas de billet", () => {
    const withTicket = {
      since: "0",
      passages: [{ ...walkIn("c1"), ticketId: "t1" }],
    };
    expect(doorPassagesSchema.safeParse(withTicket).success).toBe(false);
    expect(
      doorPassagesSchema.safeParse({
        since: "0",
        passages: [{ ...walkIn("c1"), kind: "teleport" }],
      }).success,
    ).toBe(false);
  });
});

describe("le curseur — `since` (plan-e3, § 6.4)", () => {
  const parse = (since: unknown) => doorChangesQuerySchema.safeParse({ since });

  it("zéro est un curseur : tout ce qui a changé depuis l'origine", () => {
    expect(parse("0")).toMatchObject({ success: true, data: { since: 0n } });
  });

  it("18 chiffres passent, 19 sont refusés : au-delà, il ne vient pas de nous", () => {
    expect(parse("9".repeat(18))).toMatchObject({
      success: true,
      data: { since: 999999999999999999n },
    });
    expect(parse("9".repeat(19)).success).toBe(false);
  });

  it("refuse le vide, le négatif, le décimal, l'exposant et le nombre JSON", () => {
    for (const bad of ["", "-1", "1.5", "1e3", " 1", "0x10", 5, null, undefined]) {
      expect(parse(bad).success).toBe(false);
    }
  });
});

describe("la recherche et la page des signalés — les bornes", () => {
  it("la recherche : deux caractères au moins, 80 au plus, blancs retirés avant de compter", () => {
    const ok = (q: string) => doorSearchQuerySchema.safeParse({ q }).success;
    expect(ok("a")).toBe(false);
    expect(ok(" a ")).toBe(false);
    expect(ok("ab")).toBe(true);
    expect(ok("a".repeat(80))).toBe(true);
    expect(ok("a".repeat(81))).toBe(false);
  });

  it("la page : 0 de décalage, de 1 à 200 par page, 50 par défaut", () => {
    const parse = (query: object) => doorCounterQuerySchema.safeParse(query);
    expect(parse({})).toMatchObject({ success: true, data: { offset: 0, limit: 50 } });
    expect(parse({ limit: "200" }).success).toBe(true);
    expect(parse({ limit: "201" }).success).toBe(false);
    expect(parse({ limit: "0" }).success).toBe(false);
    expect(parse({ offset: "-1" }).success).toBe(false);
    expect(parse({ offset: "1.5" }).success).toBe(false);
  });
});
