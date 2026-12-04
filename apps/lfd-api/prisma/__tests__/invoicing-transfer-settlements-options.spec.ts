import {
  assertTransferSettlementsTarget,
  parseTransferSettlementsArgs,
  transferSettlementsReport,
} from "../invoicing-transfer-settlements-options.js";

/**
 * L'essai à sec du registre des règlements par virement : `--dry-run`
 * obligatoire, cible locale seulement sauf `--production` ET le nom de la
 * base retapé ; le rapport dit d'abord les comptes, puis chaque refus.
 */

const LOCAL = "postgresql://lfd:lfd@localhost:5433/lfc_b2b";
const REMOTE = "postgres://user:secret@pooled.db.prisma.io:5432/lfd_prod?sslmode=require";

describe("les options de l'essai à sec des règlements par virement", () => {
  it("--dry-run obligatoire ; le `--` de pnpm est ignoré", () => {
    expect(parseTransferSettlementsArgs(["--", "--dry-run"])).toEqual({
      mode: "dry-run",
      production: null,
    });
    expect(() => parseTransferSettlementsArgs([])).toThrow(/--dry-run/u);
    expect(() => parseTransferSettlementsArgs(["--dry-run", "--apply"])).toThrow(
      /Option inconnue/u,
    );
  });

  it("--production prend le nom retapé, et le refuse absent", () => {
    expect(parseTransferSettlementsArgs(["--dry-run", "--production", "lfd_prod"])).toEqual({
      mode: "dry-run",
      production: "lfd_prod",
    });
    expect(() => parseTransferSettlementsArgs(["--dry-run", "--production"])).toThrow(
      /nom de la base/u,
    );
  });

  it("une base distante sans --production est refusée ; avec le bon nom, admise", () => {
    expect(() =>
      assertTransferSettlementsTarget(REMOTE, { mode: "dry-run", production: null }),
    ).toThrow();
    expect(() =>
      assertTransferSettlementsTarget(LOCAL, { mode: "dry-run", production: null }),
    ).not.toThrow();
    expect(() =>
      assertTransferSettlementsTarget(REMOTE, { mode: "dry-run", production: "lfd_prod" }),
    ).not.toThrow();
    expect(() =>
      assertTransferSettlementsTarget(REMOTE, { mode: "dry-run", production: "lfd_dev" }),
    ).toThrow(/Nom de base retapé/u);
  });

  it("le rapport compte, puis nomme chaque refus avant les lignes recopiées", () => {
    const settledAt = new Date(0);
    expect(
      transferSettlementsReport(
        [{ invoiceId: "inv_1", bankTransferRef: "vir_1", settledAt }],
        [{ invoiceId: "inv_2", transferIds: ["vir_2", "vir_3"], orders: 2, settledOrders: 2 }],
      ),
    ).toEqual([
      "Registre des règlements par virement — ESSAI À SEC (rien n'est écrit)",
      "  1 ligne(s) que la recopie écrirait · 1 facture(s) que la vérification refuserait",
      "  REFUS inv_2 — 2/2 bon(s) réglé(s), virement(s) cité(s) : vir_2, vir_3",
      `  inv_1 — virement vir_1, réglée le ${settledAt.toISOString()}`,
    ]);
  });
});
