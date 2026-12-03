// node --test dev-toolbox/__tests__/invoicing-pdf-anatomy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";

import {
  differingViews,
  facturXml,
  pdfSkeleton,
  pdfStreams,
  pdfViews,
} from "../invoicing/pdf-anatomy.mjs";

const XML =
  '<?xml version="1.0" encoding="UTF-8"?><rsm:CrossIndustryInvoice><ram:ID>FA-1</ram:ID></rsm:CrossIndustryInvoice>';

/** Un PDF minimal à la manière de `pdfkit` : un flux de page, un XML joint, compressés. */
function pdf(pageText, xml = XML) {
  const page = deflateSync(Buffer.from(pageText, "latin1"));
  const attached = deflateSync(Buffer.from(xml, "utf8"));
  return Buffer.concat([
    Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", "latin1"),
    Buffer.from(`2 0 obj\n<< /Length ${page.length} /Filter /FlateDecode >>\nstream\n`, "latin1"),
    page,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
    Buffer.from(
      `3 0 obj\n<< /Type /EmbeddedFile /Params << /Size 9 >> /Length ${attached.length} /Filter /FlateDecode >>\nstream\n`,
      "latin1",
    ),
    attached,
    Buffer.from("\nendstream\nendobj\ntrailer\n%%EOF\n", "latin1"),
  ]);
}

test("décompresse chaque flux, dans l'ordre du fichier", () => {
  const streams = pdfStreams(pdf("BT (Total 12,00) Tj ET"));
  assert.deepEqual(
    streams.map((stream) => [stream.object, stream.text.slice(0, 5)]),
    [
      ["2 0", "BT (T"],
      ["3 0", "<?xml"],
    ],
  );
});

test("le squelette garde les dictionnaires et remplace le contenu des flux", () => {
  const skeleton = pdfSkeleton(pdf("BT (Total) Tj ET"));
  assert.match(skeleton, /\/Type \/EmbeddedFile/u);
  assert.match(skeleton, /<flux de l'objet 2 0, \d+ octets>/u);
  assert.doesNotMatch(skeleton, /Total/u);
});

test("le XML Factur-X se rend une balise par ligne ; une pièce sans XML n'en a pas", () => {
  assert.equal(facturXml(pdf("BT ET")).split("\n")[2], "<ram:ID>FA-1</ram:ID>");
  assert.equal(facturXml(pdf("BT ET", '<?xml version="1.0"?><autre/>')), null);
});

test("seules les vues qui diffèrent sont nommées", () => {
  const left = pdfViews(pdf("BT (Total 12,00) Tj ET"));
  const right = pdfViews(pdf("BT (Total 12,01) Tj ET"));
  assert.deepEqual(differingViews(left, right), ["stream-001.txt"]);
  assert.deepEqual(differingViews(left, left), []);
});
