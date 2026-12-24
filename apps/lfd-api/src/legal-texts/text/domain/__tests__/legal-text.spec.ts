import { checkedContent, type LegalContentInput } from "../legal-content.js";
import {
  InvalidLegalContentError,
  LegalTextChangedError,
  NothingToPublishError,
} from "../legal-text-errors.js";
import { LegalText } from "../legal-text.js";

const REF = { application: "folie_event", holder: "arcs", kind: "sales_terms" } as const;
const content = (body: string, over: Partial<LegalContentInput> = {}) =>
  checkedContent({
    title: { fr: "CGV" },
    articles: [{ heading: { fr: "Objet" }, body: { fr: body } }],
    ...over,
  });
const by = (id: string) => ({ id, at: new Date(0), staffUserId: "marie" });

describe("LegalText", () => {
  it("un brouillon ne change rien en ligne ; publier le grave sous un numéro neuf", () => {
    const text = LegalText.blank("t", REF);
    expect(text.write(content("un"), 0)).toBe(true);
    expect(text.toPersistence()).toMatchObject({ version: 1, current: null, born: null });
    const first = text.publish(1, by("v1"));
    expect(text.write(content("deux"), 2)).toBe(true);
    expect(text.hasUnpublishedChanges).toBe(true);
    expect(text.toPersistence().current).toEqual(first);
    expect(first.content.articles[0]?.body.fr).toBe("un");
    expect(text.publish(3, by("v2")).number).toBe(2);
    expect(text.hasUnpublishedChanges).toBe(false);
  });

  it("refuse de publier rien, un texte sans article, ou le même texte", () => {
    const text = LegalText.blank("t", REF);
    expect(() => text.publish(0, by("v"))).toThrow(NothingToPublishError);
    text.write(content("", { articles: [] }), 0);
    expect(() => text.publish(1, by("v"))).toThrow(NothingToPublishError);
    text.write(content("un"), 1);
    text.publish(2, by("v1"));
    expect(() => text.publish(3, by("v2"))).toThrow(NothingToPublishError);
  });

  it("un écran périmé n'écrase rien ; réenregistrer le même texte n'écrit rien", () => {
    const text = LegalText.blank("t", REF);
    text.write(content("un"), 0);
    expect(() => text.write(content("deux"), 0)).toThrow(LegalTextChangedError);
    expect(() => text.publish(0, by("v"))).toThrow(LegalTextChangedError);
    expect(text.write(content(" un "), 0)).toBe(false);
  });

  it("borne le nombre et la longueur des articles, dans chaque langue", () => {
    const article = { heading: { fr: "A" }, body: { fr: "b" } };
    const long = { heading: { fr: "A" }, body: { fr: "b", en: "x".repeat(20_001) } };
    for (const articles of [Array.from({ length: 101 }, () => article), [long]]) {
      expect(() => content("", { articles })).toThrow(InvalidLegalContentError);
    }
  });
});
