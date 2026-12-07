import {
  AccountEmailUnverifiedError,
  CompanyChangedSinceReadError,
  CompanyHasNoHolderError,
  CompanyNotFoundError,
} from "../../../domain/errors/account-errors.js";
import {
  CompanyHasNoHolderAccountError,
  HolderTransferRaceLostError,
} from "../../../domain/errors/holder-transfer-errors.js";
import { CompanyOwnershipTransferredEvent } from "../../../domain/events/ownership-transferred.event.js";
import type { KnownAccount } from "../../../domain/ports/company-member.repository.js";
import { ChangeHolderEmailCommand } from "../change-holder-email.command.js";
import { build, FORMER, heldCompany, NEXT, OWNER } from "./change-holder-email-doubles.js";

const INTENT = "7c1f2e2a-4b0d-4a51-9a1e-3f1d2c4b5a6e";

function command(
  holder: typeof NEXT = NEXT,
  expectedRevision: number | null = 3,
): ChangeHolderEmailCommand {
  return new ChangeHolderEmailCommand("cmp_1", holder, expectedRevision, INTENT, "staff_1");
}

const TARGET: KnownAccount = {
  userId: "user_target",
  subject: "auth0|target",
  firstName: "Christophe",
  status: "active",
  emailVerified: true,
};

describe("ChangeHolderEmailHandler", () => {
  it("C0 — l'adresse est celle du compte détenteur (à la casse près) : rien", async () => {
    const { handler, calls, events } = build({ target: OWNER });

    await expect(
      handler.execute(command({ ...FORMER, email: " Dumont.C@ccas.fr " })),
    ).resolves.toEqual({ outcome: "unchanged", mailAccepted: false });

    expect(calls).toEqual([]);
    expect(events.traced).toEqual([]);
  });

  it("ouvre l'accès en gestionnaire, puis transfère dans UNE transaction, puis annonce", async () => {
    const { handler, calls, access, transfer, companies } = build();

    await expect(handler.execute(command())).resolves.toEqual({
      outcome: "transferred",
      mailAccepted: true,
    });

    expect(calls).toEqual(["access", "tx:begin", "transfer", "save", "tx:commit", "announce"]);
    // `admin` : en `owner`, l'index d'unicité refuserait la cible tant que
    // l'ancien détient.
    expect(access.opened[0]?.role).toBe("admin");
    expect(access.opened[0]?.email).toBe("cuisine@ccas.fr");
    expect(transfer.transfers).toEqual([{ from: "user_former", to: "user_target" }]);
    expect(companies.saved[0]?.contact?.email.value).toBe("cuisine@ccas.fr");
  });

  it.each<[string, KnownAccount | null]>([
    ["inconnue", null],
    ["invitée", { ...TARGET, status: "invited" }],
    ["active à l'adresse prouvée", TARGET],
  ])("transfère à une cible %s", async (_case, target) => {
    const { handler, transfer } = build({ target });

    await expect(handler.execute(command())).resolves.toMatchObject({ outcome: "transferred" });
    expect(transfer.transfers).toHaveLength(1);
  });

  it("journalise le transfert sans aucune adresse", async () => {
    const { handler, events } = build();

    await handler.execute(command());

    const [event] = events.traced;
    expect(event).toBeInstanceOf(CompanyOwnershipTransferredEvent);
    const fact = event?.journalFact();
    expect(fact?.type).toBe("company.ownership_transferred");
    expect(JSON.stringify(fact?.payload)).not.toContain("@");
    expect(fact?.payload).toMatchObject({
      from: { id: "user_former", name: "Christophe Dumont" },
      to: { id: "user_target" },
    });
  });

  it("refuse une cible active non prouvée, sans rien transférer", async () => {
    const { handler, calls } = build({
      access: new AccountEmailUnverifiedError("cuisine@ccas.fr"),
    });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(AccountEmailUnverifiedError);
    expect(calls).toEqual(["access"]);
  });

  it("une course perdue lève le 409 nommé et n'annonce rien", async () => {
    const { handler, calls } = build({ transfer: new HolderTransferRaceLostError("cmp_1") });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(HolderTransferRaceLostError);
    expect(calls).not.toContain("announce");
    expect(calls).not.toContain("save");
  });

  it("déjà fait par un geste identique : ni fiche, ni fait", async () => {
    const { handler, calls, events } = build({ transfer: "already_done" });

    await handler.execute(command());

    expect(calls).not.toContain("save");
    expect(events.traced).toEqual([]);
  });

  it("refuse une fiche lue à une autre révision AVANT d'ouvrir un accès", async () => {
    const { handler, calls } = build();

    await expect(handler.execute(command(NEXT, 2))).rejects.toBeInstanceOf(
      CompanyChangedSinceReadError,
    );
    expect(calls).toEqual([]);
  });

  it("refuse une société sans compte détenteur", async () => {
    const { handler, calls } = build({ owner: null });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(CompanyHasNoHolderAccountError);
    expect(calls).toEqual([]);
  });

  it("refuse une fiche sans détenteur avant tout effet", async () => {
    const { handler, calls } = build({
      company: () => heldCompany(null),
    });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(CompanyHasNoHolderError);
    expect(calls).toEqual([]);
  });

  it("refuse une société inconnue", async () => {
    const { handler } = build({ company: () => null });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(CompanyNotFoundError);
  });

  it("un échec de la transaction rend l'intention : le même clic achève le geste", async () => {
    const failing = build({ saveFails: new Error("base indisponible") });
    await expect(failing.handler.execute(command())).rejects.toThrow("base indisponible");
    expect(failing.calls).not.toContain("announce");
  });

  it("un second clic de même intention ne rouvre rien", async () => {
    const { handler, access } = build();

    await handler.execute(command());
    await expect(handler.execute(command())).resolves.toEqual({
      outcome: "transferred",
      mailAccepted: true,
    });
    expect(access.opened).toHaveLength(1);
  });
});
