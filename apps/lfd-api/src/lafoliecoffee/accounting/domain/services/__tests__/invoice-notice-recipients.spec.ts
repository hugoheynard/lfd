import {
  invoiceNoticeRecipients,
  oneOffNoticeRecipients,
  soleSiteOf,
} from "../invoice-notice-recipients.js";

const contact = (n: number, email: string) => ({ id: `contact:${String(n)}`, email });
const site = (n: number, email: string) => ({ id: `user:${String(n)}`, email });

describe("à qui part « Votre facture » (Q3)", () => {
  it("le contact de facturation du payeur, puis les rôles facturation des sous-comptes", () => {
    expect(
      invoiceNoticeRecipients(
        {
          billingContacts: [contact(1, "compta@principal.test")],
          owner: { id: "user:owner", email: "patron@principal.test" },
        },
        [site(2, "compta@chalet.test"), site(3, "gerant@chalet.test")],
      ),
    ).toEqual([
      { id: "contact:1", email: "compta@principal.test", source: "billing_contact" },
      { id: "user:2", email: "compta@chalet.test", source: "site_billing" },
      { id: "user:3", email: "gerant@chalet.test", source: "site_billing" },
    ]);
  });

  /** Régression : le second contact de facturation du payeur ne recevait jamais la facture. */
  it("tous les contacts de facturation du payeur, du plus ancien au plus récent, sans son détenteur", () => {
    expect(
      invoiceNoticeRecipients(
        {
          billingContacts: [
            contact(1, "compta@chalet.test"),
            contact(2, "responsable@chalet.test"),
            contact(3, "COMPTA@chalet.test"),
          ],
          owner: { id: "user:owner", email: "patron@chalet.test" },
        },
        [],
      ),
    ).toEqual([
      { id: "contact:1", email: "compta@chalet.test", source: "billing_contact" },
      { id: "contact:2", email: "responsable@chalet.test", source: "billing_contact" },
    ]);
  });

  it("sans contact de facturation, le détenteur du payeur — comme l'avis de prélèvement", () => {
    expect(
      invoiceNoticeRecipients(
        { billingContacts: [], owner: { id: "user:owner", email: " patron@port.test " } },
        [],
      ),
    ).toEqual([{ id: "user:owner", email: "patron@port.test", source: "owner" }]);
  });

  it("dédoublonne sans tenir compte de la casse : une boîte, un message, sous la première source et son identifiant", () => {
    expect(
      invoiceNoticeRecipients(
        { billingContacts: [contact(1, "Compta@Groupe.test")], owner: null },
        [
          site(2, "compta@groupe.test"),
          site(3, "chalet@groupe.test"),
          site(4, "CHALET@groupe.test"),
        ],
      ),
    ).toEqual([
      { id: "contact:1", email: "Compta@Groupe.test", source: "billing_contact" },
      { id: "user:3", email: "chalet@groupe.test", source: "site_billing" },
    ]);
  });

  it("écarte une adresse vide ou sans arobase, sans rien deviner", () => {
    expect(
      invoiceNoticeRecipients(
        { billingContacts: [contact(1, "  ")], owner: { id: "user:owner", email: "" } },
        [site(2, ""), site(3, "pas-une-adresse")],
      ),
    ).toEqual([]);
  });

  it("un payeur absent de la carte n'empêche pas de prévenir les sous-comptes", () => {
    expect(invoiceNoticeRecipients(undefined, [site(2, "compta@chalet.test")])).toEqual([
      { id: "user:2", email: "compta@chalet.test", source: "site_billing" },
    ]);
  });
});

describe("à qui part la facture d'un acheteur ponctuel", () => {
  it("à son adresse, sous son identifiant, jamais sous l'adresse", () => {
    expect(oneOffNoticeRecipients("oob_1", " camille@martin.fr ")).toEqual([
      { id: "one_off_buyer:oob_1", email: "camille@martin.fr", source: "one_off_buyer" },
    ]);
  });

  it.each([null, "", "  "])("sans adresse (%p) : personne", (email) => {
    expect(oneOffNoticeRecipients("oob_1", email)).toEqual([]);
  });
});

describe("le site à qui la facture peut partir", () => {
  const PAYER = "principal";

  it("le site dont la pièce ne porte que les bons", () => {
    expect(soleSiteOf(["chalet"], PAYER)).toBe("chalet");
    expect(soleSiteOf(["chalet", "chalet", "chalet"], PAYER)).toBe("chalet");
  });

  /** Régression : chaque site d'une facture groupée la recevait, avec les bons de ses frères. */
  it("personne quand la pièce porte les bons de deux sites", () => {
    expect(soleSiteOf(["chalet", "refuge"], PAYER)).toBeNull();
    expect(soleSiteOf(["chalet", "chalet", "refuge"], PAYER)).toBeNull();
  });

  it("personne quand la pièce porte aussi un bon du payeur, où qu'il soit dans la liste", () => {
    expect(soleSiteOf(["chalet", PAYER], PAYER)).toBeNull();
    expect(soleSiteOf([PAYER, "chalet"], PAYER)).toBeNull();
  });

  it("personne quand un bon n'a pas de société", () => {
    expect(soleSiteOf(["chalet", null], PAYER)).toBeNull();
    expect(soleSiteOf([null, "chalet"], PAYER)).toBeNull();
    expect(soleSiteOf([null], PAYER)).toBeNull();
  });

  it("personne quand tous les bons sont au payeur, ou quand la pièce n'en a aucun", () => {
    expect(soleSiteOf([PAYER, PAYER], PAYER)).toBeNull();
    expect(soleSiteOf([], PAYER)).toBeNull();
  });
});
