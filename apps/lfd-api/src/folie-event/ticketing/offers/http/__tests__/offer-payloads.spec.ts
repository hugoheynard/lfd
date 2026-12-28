import { offerTicketsSchema } from "../offer-payloads.js";

const recipient = (index: number) => ({
  name: `Invité ${String(index)}`,
  email: `invite.${String(index)}@example.fr`,
  language: "fr" as const,
  count: 1,
});

const list = (size: number) => ({
  sessionId: "s1",
  ticketTypeId: "t1",
  reason: "press",
  note: "",
  recipients: Array.from({ length: size }, (_, index) => recipient(index)),
});

describe("offerTicketsSchema — la forme d'une liste d'offerts", () => {
  it("accepte une liste de 500 personnes, refuse celle de 501", () => {
    expect(offerTicketsSchema.safeParse(list(500)).success).toBe(true);
    expect(offerTicketsSchema.safeParse(list(501)).success).toBe(false);
  });

  it("laisse la liste vide au domaine, qui la refuse en nommant le geste", () => {
    expect(offerTicketsSchema.safeParse(list(0)).success).toBe(true);
  });

  it("refuse un champ inconnu, une langue hors fr/en et un nombre non entier", () => {
    const base = list(1);
    expect(offerTicketsSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(
      offerTicketsSchema.safeParse({ ...base, recipients: [{ ...recipient(0), language: "it" }] })
        .success,
    ).toBe(false);
    expect(
      offerTicketsSchema.safeParse({ ...base, recipients: [{ ...recipient(0), count: 1.5 }] })
        .success,
    ).toBe(false);
  });
});
