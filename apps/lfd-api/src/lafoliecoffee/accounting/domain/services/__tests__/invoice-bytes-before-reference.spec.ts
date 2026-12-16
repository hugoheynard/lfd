import { createHash } from "node:crypto";

import {
  breakdownOf,
  issueInput,
  line,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import { renderInvoicePdf } from "../../../../../invoicing/channels/documents/index.js";
import { facturXSamples } from "./facturx-samples.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";

/**
 * **Une pièce sans référence du client garde ses octets**
 * (`reference-de-commande-du-client.md`, § 5 et § 6) : la référence dans la
 * note des commandes et le BT-13 n'apparaissent qu'avec une référence. Les
 * empreintes du XML Factur-X ci-dessous ont été prises sur le code d'AVANT la
 * référence, le 2026-12-01, pour chaque pièce témoin, plus une facture de
 * soixante-dix lignes. Seule « dossier-au-poids » date du regroupement des
 * lignes (2026-12-16), qui change ce qu'elle émet. Un XML qui bouge dit toujours quelque chose.
 *
 * Le PDF, lui, n'a pas d'empreinte fixe : sa compression dépend de la machine
 * (le poste et la CI rendent des octets différents pour le même dessin). On
 * vérifie qu'il se rend à l'identique deux fois, et l'absence de la page de
 * correspondance est tenue par `invoice-pdf-correspondence.spec.ts`.
 */
const BEFORE_THE_REFERENCE: readonly (readonly [string, string])[] = [
  ["facture-du-mois", "74c5dc5bcf9ae3a7fb9807c703de2fb9adc535ee392cf2e67f4cd27a8dbdc1be"],
  [
    "plusieurs-taux-remise-livraison",
    "65a07c68935b19fe80f94f012b4947d2b8ec50514febb554d237b281dd86af30",
  ],
  ["prelevement-sepa", "c124212c38cb55d2da43b423d53a0d731d946c8c472fd2e0d8af270ad896afd4"],
  ["virement-sepa", "364b34c6ff20ed244388095e4269c698f0163326fa238e34e669522142c95dee"],
  [
    "organisme-public-engagement",
    "d387b4aa6ee3e6ce32dfcf8835cf571147307b149710d077ee34ec815e5685b6",
  ],
  ["carte-acquittee", "5d153180099315bd39bbfb78c072c62bbcdc220f5bbde15fd66a5b8ec30e7ca7"],
  ["avoir-partiel", "736511019e8684dc643fded88eeecafac400c329f69ee52291594cc06b44f12c"],
  ["quantites-au-kilo", "975d3fdd1ffcf6d67039636a17003585e132013e30d95d14ed62c63256c7992b"],
  ["remises-bon-par-bon", "982edebcd478be492afc18b343b79b4a653259ece02a4475018130ae579f279f"],
  ["dossier-au-poids", "2131ec4aded9907717b3db3d48b7eea727c3ab7e0458c22a27e673dfdc988d2a"],
  [
    "promotions-cumulees-deux-taux",
    "1dc17f129eca4e9938d4d2824829b1ebc71487923b84ed1236cb923ab563dcd8",
  ],
  ["promotion-dans-le-prix", "a3bb86fc4837ef7802079f5c358d6ffde5e26c4b68ee08d8dce6f2f846f57ee6"],
  ["livraison-offerte", "c9ad1c2522495dddbb758aef5d5a620aff472b5dcb7c3ee8e587616c18ee48a8"],
  ["longue", "cea2928f0e508330334307afe0e96ac52896bf26452313a8848ff4cd61d48634"],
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

  it.each(BEFORE_THE_REFERENCE)("%s", async (name, xmlSha256) => {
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
    const again = await renderInvoicePdf({ invoice, xml, fonts: TEST_FONTS, logo: null });
    expect(sha256(again)).toBe(sha256(pdf));
  });
});
