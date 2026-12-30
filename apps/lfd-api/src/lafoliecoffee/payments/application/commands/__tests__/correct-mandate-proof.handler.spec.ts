import { AesGcmFieldCipher } from "../../../../../platform/crypto/aes-gcm-field-cipher.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { InvalidScannedDocumentError } from "../../../../../platform/shared/errors/storage-errors.js";
import type { DocumentStore } from "../../../../../platform/storage/document-store.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { MandateDateHolder } from "../../../../accounting/domain/ports/mandate-date-holder.reader.js";
import { PaymentMandate } from "../../../domain/entities/payment-mandate.js";
import {
  MandateNotFoundError,
  MandateSignatureDateHeldError,
} from "../../../domain/errors/mandate-errors.js";
import { MandateProofChangedError } from "../../../domain/errors/mandate-proof-errors.js";
import type { ProofCorrectionTrace } from "../../../domain/ports/mandate-proof-corrections.js";
import { proofRevisionOf } from "../../../domain/services/proof-revision.js";
import { CorrectMandateProofCommand } from "../correct-mandate-proof.command.js";
import { CorrectMandateProofHandler } from "../correct-mandate-proof.handler.js";
import { activeMandate, doubles } from "./staff-mandate-doubles.js";

// Les dates ne sont comparées qu'à l'horloge figée et entre elles.
const NOW = new Date("2026-12-30T10:00:00.000Z");
const PDF = Buffer.from("%PDF-1.4\nbon mandat", "latin1");
const OLD_KEY = "cle/mauvaise";
const SAME_DAY = "2026-11-26";
const RIGHT_DAY = "2026-12-15";

function wrongMandate(creditorId: string | null = "ent_1"): PaymentMandate {
  return PaymentMandate.reconstitute({
    ...activeMandate().toSnapshot(),
    acceptedAt: new Date("2026-11-25T23:00:00.000Z"),
    proofStorageKey: OLD_KEY,
    proofFileName: "mauvais.jpeg",
    creditorId,
  });
}

function setup(options: {
  readonly mandate?: PaymentMandate;
  readonly holders?: readonly (MandateDateHolder | null)[];
  readonly refuseWrite?: boolean;
}) {
  const mandate = options.mandate ?? wrongMandate();
  const objects = new Set([OLD_KEY]);
  const recorded: { mandate: PaymentMandate; trace: ProofCorrectionTrace }[] = [];
  const events = new RecordingPublisher();
  const holders = [...(options.holders ?? [])];
  const store: DocumentStore = {
    save: (key) => {
      objects.add(key);
      return Promise.resolve(key);
    },
    delete: (key) => {
      objects.delete(key);
      return Promise.resolve();
    },
    read: () => Promise.reject(new Error("non lu")),
    readIfPresent: () => Promise.resolve(null),
  };
  const { repo } = doubles({});
  repo.findById = () => Promise.resolve(mandate);
  const handler = new CorrectMandateProofHandler(
    repo,
    {
      record: (written, _replaced, trace) => {
        if (options.refuseWrite === true) {
          return Promise.reject(new MandateProofChangedError());
        }
        recorded.push({ mandate: written, trace });
        return Promise.resolve();
      },
    },
    { holderOf: () => Promise.resolve(holders.shift() ?? null) },
    store,
    new AesGcmFieldCipher(Buffer.alloc(32, 5)),
    new FixedClock(NOW),
    events,
    new DirectUnitOfWork(),
    inMemoryIntents(),
  );
  const run = (over: { signedAt?: string; companyId?: string; bytes?: Buffer } = {}) =>
    handler.execute(
      new CorrectMandateProofCommand(
        over.companyId ?? "cmp_1",
        "mdt_1",
        {
          fileName: "bon.pdf",
          bytes: over.bytes ?? PDF,
          signedAt: over.signedAt ?? RIGHT_DAY,
          reason: "Scan d'une autre société",
          proofRevision: proofRevisionOf(OLD_KEY),
        },
        "staff_1",
        "cle-1",
      ),
    );
  return { run, objects, recorded, events };
}

describe("CorrectMandateProofHandler — remplacer le scan d'un mandat actif", () => {
  it("écrit la pièce et la date neuves, garde l'ancien scan, et trace le geste", async () => {
    const { run, objects, recorded, events } = setup({});
    await run();

    const [written] = recorded;
    expect(written?.mandate.toSnapshot()).toMatchObject({
      reference: "RUM-123",
      status: "active",
      acceptedAt: new Date("2026-12-14T23:00:00.000Z"),
      proofFileName: "bon.pdf",
    });
    expect(written?.trace).toEqual({
      staffUserId: "staff_1",
      at: NOW,
      reason: "Scan d'une autre société",
    });
    expect(objects.has(OLD_KEY)).toBe(true);
    expect(objects.size).toBe(2);
    expect(events.traced.map((event) => event.journalFact())).toMatchObject([
      {
        type: "payment_mandate.proof_corrected",
        payload: {
          reference: "RUM-123",
          fileName: "bon.pdf",
          signedAt: RIGHT_DAY,
          previousSignedAt: SAME_DAY,
          reason: "Scan d'une autre société",
        },
      },
    ]);
  });

  it("🔴 déjà connu de la banque : le scan se remplace quand même, à date inchangée", async () => {
    const { run, recorded } = setup({ holders: ["sent", "sent"] });
    await run({ signedAt: SAME_DAY });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.mandate.acceptedAt).toEqual(new Date("2026-11-25T23:00:00.000Z"));
  });

  it.each(["sent", "open_batch", "open_export"] as const)(
    "refuse la date, sans rien ranger, quand « %s » la retient",
    async (holder) => {
      const { run, objects, recorded } = setup({ holders: [holder] });
      await expect(run()).rejects.toBeInstanceOf(MandateSignatureDateHeldError);
      expect(recorded).toHaveLength(0);
      expect([...objects]).toEqual([OLD_KEY]);
    },
  );

  it("un lot constitué pendant l'envoi : refusé, et le fichier neuf est retiré", async () => {
    const { run, objects, recorded } = setup({ holders: [null, "open_batch"] });
    await expect(run()).rejects.toBeInstanceOf(MandateSignatureDateHeldError);
    expect(recorded).toHaveLength(0);
    expect([...objects]).toEqual([OLD_KEY]);
  });

  it("un mandat repris d'un autre créancier garde sa date", async () => {
    const { run } = setup({ mandate: wrongMandate(null) });
    await expect(run()).rejects.toBeInstanceOf(MandateSignatureDateHeldError);
  });

  it("un autre geste passé entre-temps : le fichier neuf est retiré", async () => {
    const { run, objects } = setup({ refuseWrite: true });
    await expect(run()).rejects.toBeInstanceOf(MandateProofChangedError);
    expect([...objects]).toEqual([OLD_KEY]);
  });

  it("refuse le mandat d'une autre société", async () => {
    await expect(setup({}).run({ companyId: "cmp_2" })).rejects.toBeInstanceOf(
      MandateNotFoundError,
    );
  });

  it("refuse un fichier qui n'est pas une pièce, sans rien ranger", async () => {
    const { run, objects } = setup({});
    await expect(run({ bytes: Buffer.from("bonjour") })).rejects.toBeInstanceOf(
      InvalidScannedDocumentError,
    );
    expect([...objects]).toEqual([OLD_KEY]);
  });

  it("deux envois de la même intention : une seule correction", async () => {
    const { run, recorded } = setup({});
    await run();
    await run();
    expect(recorded).toHaveLength(1);
  });
});
