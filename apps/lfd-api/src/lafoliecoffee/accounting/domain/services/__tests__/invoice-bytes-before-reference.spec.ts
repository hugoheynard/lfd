import { createHash } from "node:crypto";

import { breakdownOf, issueInput, line } from "../../entities/__tests__/invoice-fixtures.js";
import { Invoice } from "../../entities/invoice.js";
import { renderFacturXml } from "../facturx-xml.js";
import { renderInvoicePdf } from "../invoice-pdf.js";
import { facturXSamples } from "./facturx-samples.js";
import { TEST_FONTS } from "./invoice-fonts-fixture.js";

/**
 * **Une pièce sans référence du client garde ses octets** (plan
 * `reference-de-commande-du-client.md`, § 5 et § 6) : la page de
 * correspondance des bons et la référence dans la note des commandes
 * n'apparaissent qu'avec une référence. Les empreintes ci-dessous ont été
 * prises sur le code d'AVANT la référence, le 2026-12-01 — XML Factur-X et
 * PDF/A-3 — pour chaque pièce témoin, plus une facture de soixante-dix lignes
 * qui passe sur plusieurs pages.
 *
 * ⚠️ Une montée de `pdfkit` ou des polices de test change les octets du PDF
 * sans rien dire d'une référence : la liste se reprend alors sur un rendu
 * dont on a vérifié qu'il ne porte aucune référence. Un XML qui bouge, lui,
 * dit toujours quelque chose.
 */
const BEFORE_THE_REFERENCE: readonly (readonly [string, string, string])[] = [
  [
    "facture-du-mois",
    "74c5dc5bcf9ae3a7fb9807c703de2fb9adc535ee392cf2e67f4cd27a8dbdc1be",
    "f0313a62e0ba5454c88f33dbde59238effa70e3f3d4b48473e8a77ac6dd2d82e",
  ],
  [
    "plusieurs-taux-remise-livraison",
    "65a07c68935b19fe80f94f012b4947d2b8ec50514febb554d237b281dd86af30",
    "c273f0e08e27c7f0ad753ee05af8fe603bfa6749b1f4b6c9e6d80e17223e2f9e",
  ],
  [
    "prelevement-sepa",
    "c124212c38cb55d2da43b423d53a0d731d946c8c472fd2e0d8af270ad896afd4",
    "f1995ab2fe4f918549642c33d3be137f43eb2c77c35bf077a20cf0fcdc5bda92",
  ],
  [
    "virement-sepa",
    "364b34c6ff20ed244388095e4269c698f0163326fa238e34e669522142c95dee",
    "f11d0d8d91f9ef5a8206c623d94869886734909404f07a9f4499b64914c06d65",
  ],
  [
    "organisme-public-engagement",
    "d387b4aa6ee3e6ce32dfcf8835cf571147307b149710d077ee34ec815e5685b6",
    "8f9c46dd7e8cbe498aedc27e81e4cc39ca6c89c148142c0fe3f9b88bb92b505a",
  ],
  [
    "carte-acquittee",
    "5d153180099315bd39bbfb78c072c62bbcdc220f5bbde15fd66a5b8ec30e7ca7",
    "0d06bcfffe8cb1a0a04ae90d1360d5f169359580956f026f15a0b1825249b126",
  ],
  [
    "avoir-partiel",
    "736511019e8684dc643fded88eeecafac400c329f69ee52291594cc06b44f12c",
    "dcc970608f85f484a2ea45a47bc74631a74c6eba3197e5b65ed0ed10176cd908",
  ],
  [
    "quantites-au-kilo",
    "975d3fdd1ffcf6d67039636a17003585e132013e30d95d14ed62c63256c7992b",
    "9ad05de0e114a74caf17ce745ebd816aea017ea1a870a61fae01958e9a9c2c93",
  ],
  [
    "remises-bon-par-bon",
    "982edebcd478be492afc18b343b79b4a653259ece02a4475018130ae579f279f",
    "5039dbf84eda7d37c274ca1d263aadc88dfe2e7a86c024488ce0802769ed456f",
  ],
  [
    "dossier-au-poids",
    "73453401d89c0ae770e2eecbf872334e08218619e49bbb066236a739d8ab8bb0",
    "b7dad5e3f30dccacec0a82cd560d33f4b5c67403393f2db423284a42132b0591",
  ],
  [
    "promotions-cumulees-deux-taux",
    "1dc17f129eca4e9938d4d2824829b1ebc71487923b84ed1236cb923ab563dcd8",
    "c1e1100e6ff6ba2295b6879d40a0d822a14677f0eaba397a8429a8b45fcd9a54",
  ],
  [
    "promotion-dans-le-prix",
    "a3bb86fc4837ef7802079f5c358d6ffde5e26c4b68ee08d8dce6f2f846f57ee6",
    "3818a57c7095ae02e2699393cc8753dd19a6bf29fa254ea31fd53de2abeb8369",
  ],
  [
    "livraison-offerte",
    "c9ad1c2522495dddbb758aef5d5a620aff472b5dcb7c3ee8e587616c18ee48a8",
    "4b5e638458a90d7c3f52e03bf1b0f54abcaf711f366a53a546bc4a14e79cd289",
  ],
  [
    "longue",
    "cea2928f0e508330334307afe0e96ac52896bf26452313a8848ff4cd61d48634",
    "169faf0a1d70bf6177236fda7a30f948dccf15a608fbfbd396de485e8b8cecbd",
  ],
];

function sha256(bytes: string | Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function piecesWithoutReference(): ReadonlyMap<string, Invoice> {
  const many = Array.from({ length: 70 }, (_, index) => line(`SKU${String(index)}`, 5.5, 100));
  const pieces = new Map(facturXSamples().map((sample) => [sample.name, sample.invoice]));
  pieces.set("longue", Invoice.issue(issueInput({ lines: many, vat: breakdownOf(many) })));
  return pieces;
}

describe("une pièce sans référence du client : les mêmes octets qu'avant la référence", () => {
  const pieces = piecesWithoutReference();

  it.each(BEFORE_THE_REFERENCE)("%s", async (name, xmlSha256, pdfSha256) => {
    const invoice = pieces.get(name);
    if (invoice === undefined) {
      throw new Error(`pièce témoin introuvable : ${name}`);
    }
    const xml = renderFacturXml(invoice);
    const pdf = await renderInvoicePdf({ invoice, xml, fonts: TEST_FONTS, logo: null });

    expect(invoice.toState().orders.some((order) => order.externalOrderNumber !== undefined)).toBe(
      false,
    );
    expect(sha256(xml)).toBe(xmlSha256);
    expect(sha256(pdf)).toBe(pdfSha256);
  });
});
