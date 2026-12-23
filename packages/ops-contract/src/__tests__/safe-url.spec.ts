import { safeUrl } from "../safe-url.js";

describe("safeUrl", () => {
  it("retire les paramètres et le fragment", () => {
    expect(safeUrl("https://site/commandes?email=a@b.fr")).toBe("https://site/commandes");
    expect(safeUrl("https://site/billets#jeton-secret")).toBe("https://site/billets");
  });

  it.each([
    ["https://api/mail/unsubscribe/eyJhbGciOi1234.abcDEF_567-xyz", "https://api/mail/unsubscribe/"],
    ["https://site/payer/aB3dE5fG7hJ9kL1mN3pQ5r", "https://site/payer/"],
    ["https://admin/retrait/F5ZC3CWMY76964141QS2FCQDY9", "https://admin/retrait/"],
    ["/retrait/court", "/retrait/"],
    ["https://site/autre/aB3dE5fG7hJ9kL1mN3pQ5r", "https://site/autre/"],
  ])("masque le jeton de %s", (url, before) => {
    expect(safeUrl(url)).toBe(`${before}[jeton]`);
  });

  it.each([
    "https://admin/commandes/cmxw59auw00cu1v09o3yw8kdg",
    "https://admin/commandes/ord_01JFV3Q8ZK5T7W9XABCDEFGHJK",
    "https://admin/x/3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    "https://site/boutique/beurre-de-savoie-aop-demi-sel",
    "/admin/versions",
  ])("garde %s, qui n'ouvre rien", (url) => {
    expect(safeUrl(url)).toBe(url);
  });
});
