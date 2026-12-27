import { b2bMailTemplates, type B2bMails } from "../mail-templates.js";
import { MAIL_CASES } from "./rendering-golden/mail-rendering.cases.js";

/**
 * La confirmation d'une commande facturée à part : elle renvoie à sa propre
 * facture, dans la langue du client. Les empreintes de
 * `mail-rendering.golden.json` tiennent que les autres ne changent pas.
 */

const KEY = "customer.order-placed";
const render = b2bMailTemplates({
  supportEmail: "admin@lfc.test",
  backOfficeUrl: "https://bo.lfc.test",
})[KEY];

function account(): B2bMails[typeof KEY] {
  const data = MAIL_CASES[KEY]["account"];
  if (data === undefined) {
    throw new Error("le cas « account » a disparu des cas de rendu");
  }
  return data;
}

function own(locale: "fr" | "en" | "it"): B2bMails[typeof KEY] {
  const data = account();
  return {
    ...data,
    locale,
    sheet: { ...data.sheet, money: { ...data.sheet.money, separateInvoice: true } },
  };
}

describe("le courriel d'une commande facturée à part", () => {
  it.each([
    ["fr", "sur sa propre facture", "facture du mois"],
    ["en", "on its own invoice", "monthly invoice"],
    ["it", "sulla propria fattura", "fattura del mese"],
  ] as const)("en %s, HTML et texte disent « %s »", (locale, words, monthly) => {
    const mail = render(own(locale));

    for (const body of [mail.html, mail.text ?? ""]) {
      expect(body).toContain(words);
      expect(body).not.toContain(monthly);
    }
  });

  it("rien d'autre ne change que ces mots", () => {
    const ordinary = render(account()).html;

    expect(render(own("fr")).html).toBe(
      ordinary.replaceAll("sur la facture du mois", "sur sa propre facture"),
    );
  });
});
