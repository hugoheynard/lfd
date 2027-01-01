import {
  SalesTermsMissingError,
  TermsChangedError,
  TermsNotAcceptedError,
} from "../../domain/terms-errors.js";
import { SalesTermsDesk } from "../sales-terms-desk.js";
import { TermsOfUseDesk } from "../terms-of-use-desk.js";
import { CurrentTerms, EntryNotice } from "./terms-doubles.js";

const AT = new Date(0);

function world() {
  const terms = new CurrentTerms();
  const notices = new EntryNotice();
  return {
    terms,
    notices,
    sales: new SalesTermsDesk(terms, notices),
    use: new TermsOfUseDesk(terms),
  };
}

async function seen({ sales }: ReturnType<typeof world>) {
  const shown = await sales.toAccept("arcs", "e1");
  if (shown === null) throw new Error("rien à accepter");
  return shown;
}

describe("SalesTermsDesk — les conditions d'un achat", () => {
  it("ce qui était affiché s'accepte, avec sa copie des conditions d'entrée", async () => {
    const w = world();
    w.notices.notice = {
      minimumAge: 18,
      entryConditions: { fr: "Tenue" },
      partnerLogos: [],
      posterColor: null,
    };
    const accepted = await w.sales.accept(await seen(w), "arcs", "e1", AT);
    expect(accepted).toEqual({
      versionId: "cgv-1",
      acceptedAt: AT,
      entry: { minimumAge: 18, entryConditions: { fr: "Tenue" } },
    });
    await expect(w.sales.assertInForce(accepted, "arcs", "e1")).resolves.toBeUndefined();
  });

  it("une autre version, ou d'autres conditions d'entrée, demandent de relire", async () => {
    const w = world();
    const shown = await seen(w);
    w.terms.sales = "cgv-2";
    await expect(w.sales.accept(shown, "arcs", "e1", AT)).rejects.toThrow(TermsChangedError);
    w.terms.sales = "cgv-1";
    const accepted = await w.sales.accept(shown, "arcs", "e1", AT);
    w.notices.notice = {
      minimumAge: 18,
      entryConditions: null,
      partnerLogos: [],
      posterColor: null,
    };
    await expect(w.sales.assertInForce(accepted, "arcs", "e1")).rejects.toThrow(TermsChangedError);
  });

  it("sans CGV publiées, rien ne se vend", async () => {
    const w = world();
    const shown = await seen(w);
    w.terms.sales = null;
    expect(await w.sales.toAccept("arcs", "e1")).toBeNull();
    await expect(w.sales.accept(shown, "arcs", "e1", AT)).rejects.toThrow(SalesTermsMissingError);
    await expect(w.sales.assertInForce(null, "arcs", "e1")).rejects.toThrow(SalesTermsMissingError);
  });
});

describe("TermsOfUseDesk — les conditions d'utilisation", () => {
  it("rien de publié : rien à cocher, rien de gardé", async () => {
    const accepted = await world().use.accept(null, AT);
    expect(accepted).toEqual({ termsVersionId: null, termsAcceptedAt: null });
  });

  it("publiées : la case est exigée, sur la version en vigueur", async () => {
    const { terms, use } = world();
    terms.use = "cgu-2";
    await expect(use.accept(null, AT)).rejects.toThrow(TermsNotAcceptedError);
    await expect(use.accept("cgu-1", AT)).rejects.toThrow(TermsChangedError);
    expect(await use.accept("cgu-2", AT)).toEqual({ termsVersionId: "cgu-2", termsAcceptedAt: AT });
  });
});
