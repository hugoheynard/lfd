import { particularOrderDraftPayloadSchema } from "@lfd/backoffice-contracts";

import { FixedStaffAuthorDirectory } from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import type { ParticularRecord } from "../../../../account/domain/ports/particular-finder.js";
import { ParticularRecordsReader } from "../../../../account/domain/ports/particular-records.reader.js";
import { ParticularNoShowCountsReader } from "../../../domain/ports/particular-no-show-counts.reader.js";
import {
  ParticularOrderDraftRepository,
  type PendingParticularDraft,
  type StoredParticularDraft,
} from "../../../domain/ports/particular-order-draft.repository.js";
import { ListParticularOrderDraftsHandler } from "../list-particular-order-drafts.handler.js";

const SAVED_AT = new Date(0);

function pendingFor(
  buyerUserId: string,
  payload: PendingParticularDraft["payload"],
): PendingParticularDraft {
  return { buyerUserId, payload, savedAt: SAVED_AT, savedByStaffId: null };
}

class Drafts extends ParticularOrderDraftRepository {
  constructor(private readonly rows: readonly PendingParticularDraft[]) {
    super();
  }
  find(): Promise<StoredParticularDraft | null> {
    return Promise.resolve(null);
  }
  pending(): Promise<readonly PendingParticularDraft[]> {
    return Promise.resolve(this.rows);
  }
  save(): Promise<StoredParticularDraft> {
    return Promise.reject(new TypeError("une lecture n'écrit pas"));
  }
  discard(): Promise<void> {
    return Promise.reject(new TypeError("une lecture n'écrit pas"));
  }
}

class Records extends ParticularRecordsReader {
  recordsOf(): Promise<ReadonlyMap<string, ParticularRecord>> {
    return Promise.resolve(
      new Map([
        [
          "u1",
          {
            id: "u1",
            firstName: "Jeanne",
            lastName: "Martin",
            email: "jeanne@exemple.fr",
            phone: "0612345678",
            connectable: false,
          },
        ],
      ]),
    );
  }
}

class NoShows extends ParticularNoShowCountsReader {
  countsOf(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(new Map([["u1", 2]]));
  }
}

function list(rows: readonly PendingParticularDraft[]) {
  return new ListParticularOrderDraftsHandler(
    new Drafts(rows),
    new Records(),
    new NoShows(),
    new FixedStaffAuthorDirectory(),
  ).execute();
}

describe("ListParticularOrderDraftsHandler", () => {
  it("montre la personne masquée, ses non-retraits et ses articles", async () => {
    const payload = particularOrderDraftPayloadSchema.parse({
      requestedDeliveryDate: "2026-01-05",
      estimatedTotalCents: 1250,
      lines: [
        { sku: "A", quantity: 3 },
        { sku: "B", quantity: 400, saleUnit: "weight" },
      ],
    });
    const [draft] = await list([pendingFor("u1", payload)]);
    expect(draft).toMatchObject({
      person: { id: "u1", firstName: "Jeanne", noShowCount: 2 },
      content: {
        // Une ligne au poids compte pour un article.
        itemCount: 4,
        requestedDeliveryDate: "2026-01-05",
        estimatedTotalCents: 1250,
      },
    });
    expect(draft?.person.maskedEmail).not.toBe("jeanne@exemple.fr");
    expect(draft?.person.maskedPhone).not.toContain("0612345678");
  });

  it("garde un brouillon illisible sans inventer son contenu", async () => {
    expect(await list([pendingFor("u1", null)])).toMatchObject([{ content: null }]);
  });

  it("n'annonce pas l'heure d'une livraison, peut-être à moitié tapée", async () => {
    const payload = particularOrderDraftPayloadSchema.parse({
      fulfillmentMethod: "delivery",
      pickupAddressId: "point",
      requestedWindow: { start: "08:00", end: "09:00" },
      deliveryWindow: { end: "09:" },
    });
    const [draft] = await list([pendingFor("u1", payload)]);
    expect(draft?.content).toMatchObject({
      fulfillmentMethod: "delivery",
      pickupAddressId: null,
      requestedWindow: null,
    });
  });

  it("écarte une fiche qui n'est plus celle d'un particulier", async () => {
    expect(await list([pendingFor("parti", null)])).toEqual([]);
  });
});
