import { FixedBrandLogo } from "../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";
import { AT } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import {
  GESTURE,
  heldLine,
  issuing,
  source,
} from "../../entities/__tests__/purchase-order-fixtures.js";
import type { PurchaseOrderState } from "../../entities/purchase-order.js";
import { PurchaseOrderFile } from "../../entities/purchase-order-file.js";
import type { PurchaseOrderSource } from "../purchase-order-draft.js";
import { type PurchaseOrderPdfInput, renderPurchaseOrderPdf } from "../purchase-order-pdf.js";

function issued(from: PurchaseOrderSource = source()): PurchaseOrderState {
  const file = PurchaseOrderFile.rehydrate("o1", "cuisine", []);
  file.issue(issuing({ source: from }), GESTURE);
  if (file.issued === null) {
    throw new Error("un bon attendu");
  }
  return file.issued.snapshot;
}

async function bytesOf(over: Partial<PurchaseOrderPdfInput> = {}): Promise<Buffer> {
  return renderPurchaseOrderPdf({
    order: issued(),
    latestVersion: 1,
    changes: null,
    issuedByName: "Paul Martin",
    logo: await new FixedBrandLogo().load(),
    ...over,
  });
}

async function pagesOf(over: Partial<PurchaseOrderPdfInput> = {}): Promise<readonly string[]> {
  return pdfPages(await bytesOf(over)).map((page) => page.replace(/\s+/gu, " "));
}

const textOf = async (over: Partial<PurchaseOrderPdfInput> = {}) => (await pagesOf(over)).join(" ");

describe("le papier du bon", () => {
  it("dit le numéro, le fournisseur, le jour, l'heure, la personne et les lignes", async () => {
    const text = await textOf({ order: issued(source({ lines: [heldLine({ note: "tièdes" })] })) });
    for (const expected of [
      "BON DE COMMANDE BC-2026-0001 v1",
      "Cuisine",
      "Réveillon",
      "Jeudi 31 décembre 2026",
      "à 17:30",
      "Mme Roy",
      "06 01 02 03 04",
      "12 rue des Pistes",
      "4 pièces",
      "Mini pizzas",
      "tièdes",
      "Émis par Paul Martin le",
      "ne vaut pas facture",
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toMatch(/Changements|REMPLAC|ANNUL/u);
  });

  it("🔴 ne montre aucune ligne d'un autre fournisseur, ni aucun prix", async () => {
    const theirs = heldLine({ id: "l2", label: "Pain Nordique", supplierId: "atelier" });
    const text = await textOf({ order: issued(source({ lines: [heldLine(), theirs] })) });
    expect(text).not.toContain("Pain Nordique");
    // « € » se relit 0x80 : WinAnsi décodé en latin1.
    expect(text).not.toMatch(/€|\u0080|TTC|\bHT\b/u);
  });

  it("un retrait nomme le point, et personne", async () => {
    const fulfillment = { method: "pickup", pickupAddressId: "pk_1", pickupName: "Labo" } as const;
    const order = issued(source({ order: { ...source().order, fulfillment } }));
    const text = await textOf({ order });
    expect(text).toContain("Point de retrait : Labo");
    expect(text).not.toContain("Roy");
  });

  it("nomme qui commande, à côté du fournisseur ; rien sur un bon figé sans organisateur", async () => {
    const text = await textOf();
    expect(text).toMatch(/COMMANDÉ PAR.*Restaurant.*FOURNISSEUR.*Cuisine.*ÉVÉNEMENT.*Réveillon/u);
    const order = issued();
    const former = { ...order, content: { ...order.content, organizerName: null } };
    const without = await textOf({ order: former });
    expect(without).not.toContain("COMMANDÉ PAR");
    expect(without).toMatch(/FOURNISSEUR.*ÉVÉNEMENT/u);
  });

  it("🔴 sans logo, aucune page n'en porte, et toutes gardent leur titre", async () => {
    const lines = Array.from({ length: 80 }, (_, index) => heldLine({ id: `l${String(index)}` }));
    const order = issued(source({ lines }));
    const image = "/Subtype /Image";
    expect((await bytesOf({ order })).toString("latin1")).toContain(image);
    expect((await bytesOf({ order, logo: null })).toString("latin1")).not.toContain(image);
    const pages = await pagesOf({ order, logo: null });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page).toContain("BON DE COMMANDE BC-2026-0001 v1");
    }
  });

  it("une personne effacée le dit", async () => {
    const order = { ...issued(), recipient: { kind: "erased", at: AT } } as const;
    const text = await textOf({ order });
    expect(text).toContain("coordonnées effacées");
    expect(text).not.toMatch(/Roy|Pistes/u);
  });

  it("un bon remplacé ou annulé le dit en grand", async () => {
    expect(
      await textOf({ order: { ...issued(), status: "replaced" }, latestVersion: 3 }),
    ).toContain("REMPLACÉ PAR LA VERSION 3");
    expect(await textOf({ order: { ...issued(), status: "cancelled" } })).toContain("ANNULÉ");
  });

  it("encadre ce qui change", async () => {
    const text = await textOf({
      changes: [
        { kind: "changed", label: "Mini pizzas", from: "4 pièces", to: "80 pièces" },
        { kind: "added", label: "Bûche", from: null, to: "3 pièces" },
        { kind: "removed", label: "Tarte", from: "1 pièce", to: null },
        { kind: "changed", label: "Adresse modifiée", from: null, to: null },
      ],
    });
    expect(text).toContain("Changements depuis la version précédente");
    expect(text).toContain("Mini pizzas : 80 pièces au lieu de 4 pièces");
    expect(text).toContain("Ajouté : Bûche, 3 pièces");
    expect(text).toContain("Retiré : Tarte, 1 pièce");
    expect(text).toContain("Adresse modifiée");
  });

  it("🔴 une liste longue tourne les pages sans perdre une ligne ni un écart", async () => {
    const lines = Array.from({ length: 200 }, (_, index) =>
      heldLine({
        id: `l${String(index)}`,
        label: `Article ${String(index)} ${"long ".repeat(index % 7 === 0 ? 30 : 0)}fin${String(index)}.`,
        section: `Rubrique ${String(index % 5)}`,
      }),
    );
    const changes = lines.map(({ label }) => ({
      kind: "added" as const,
      label: `écart ${label}`,
      from: null,
      to: "4 pièces",
    }));
    const pages = await pagesOf({ order: issued(source({ lines })), changes });
    const text = pages.join(" ");
    for (let index = 0; index < lines.length; index += 1) {
      expect(text.split(`fin${String(index)}.`)).toHaveLength(3);
    }
    expect(pages.length).toBeGreaterThan(5);
    expect(pages.at(-1)).toContain(`${String(pages.length)}/${String(pages.length)}`);
  });

  it("rend les accents d'un texte collé depuis un Mac", async () => {
    const order = issued(source({ lines: [heldLine({ label: "Crème brûlée".normalize("NFD") })] }));
    expect(await textOf({ order })).toContain("Crème brûlée");
  });
});
