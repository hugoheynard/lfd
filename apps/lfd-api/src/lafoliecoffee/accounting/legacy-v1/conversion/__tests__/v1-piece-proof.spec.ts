import { Buffer } from "node:buffer";

import { issuedInvoice } from "../../../domain/entities/__tests__/invoice-fixtures.js";
import type { InvoiceStateV1 } from "../../../domain/entities/invoice.types.js";
import { v1StateOf } from "../../v1-state.js";
import { sha256Of } from "../pdf-proof.js";
import { proveV1Piece, type V1ProofPorts } from "../v1-piece-proof.js";

/** La conclusion de l'outil pour une pièce, ports doublés à la main. */
const ARCHIVED = Buffer.from("%PDF-1.7\nle document archivé\n%%EOF\n", "latin1");
const KEY = "invoices/FA-LFD-2026-000001.pdf";

function v1(withDocument: boolean): InvoiceStateV1 {
  const invoice = issuedInvoice();
  if (withDocument) {
    invoice.attachDocument(KEY, sha256Of(ARCHIVED));
  }
  const state = v1StateOf(invoice.toState());
  if (state === null) {
    throw new TypeError("une pièce émise aujourd'hui est v1");
  }
  return state;
}

class StubPorts implements V1ProofPorts {
  rendered = 0;
  constructor(
    private readonly output: Buffer,
    private readonly stored: Buffer | null,
  ) {}
  render(): Promise<Buffer> {
    this.rendered += 1;
    return Promise.resolve(this.output);
  }
  archived(): Promise<Buffer | null> {
    return Promise.resolve(this.stored);
  }
}

describe("proveV1Piece", () => {
  it("le rendu du corps converti a l'empreinte archivée : prouvée au niveau sha", async () => {
    const outcome = await proveV1Piece(v1(true), new StubPorts(ARCHIVED, ARCHIVED));
    expect(outcome).toMatchObject({ level: "sha", differingImages: 0 });
    expect(outcome.level === "sha" ? outcome.converted.bodyVersion : null).toBe(2);
  });

  it("une pièce sans document : convertie sans preuve d'archive, rien n'est rendu", async () => {
    const ports = new StubPorts(ARCHIVED, null);
    expect(await proveV1Piece(v1(false), ports)).toMatchObject({ level: "sans_document" });
    expect(ports.rendered).toBe(0);
  });

  it("un document introuvable au stockage : non prouvée", async () => {
    expect(await proveV1Piece(v1(true), new StubPorts(ARCHIVED, null))).toMatchObject({
      level: "non_prouvee",
      firstDifference: `document archivé introuvable sous ${KEY}`,
    });
  });

  it("un document archivé qui n'a plus son empreinte : non prouvée, sans rendre", async () => {
    const ports = new StubPorts(ARCHIVED, Buffer.from("autre chose"));
    expect(await proveV1Piece(v1(true), ports)).toMatchObject({ level: "non_prouvee" });
    expect(ports.rendered).toBe(0);
  });

  it("un rendu différent : non prouvée", async () => {
    const rendered = Buffer.from("%PDF-1.7\nun autre document\n%%EOF\n", "latin1");
    expect(await proveV1Piece(v1(true), new StubPorts(rendered, ARCHIVED))).toMatchObject({
      level: "non_prouvee",
    });
  });
});
