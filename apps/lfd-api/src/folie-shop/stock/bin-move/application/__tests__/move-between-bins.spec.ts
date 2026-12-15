import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { reservationWorld } from "../../../reservation/application/__tests__/reservation-doubles.js";
import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { SameBinError } from "../../domain/bin-move.js";
import { MoveBetweenBinsCommand, MoveBetweenBinsHandler } from "../move-between-bins.js";

function world() {
  const stock = reservationWorld();
  const journal = new RecordingJournal();
  const handler = new MoveBetweenBinsHandler(
    stock.locations,
    stock.postings,
    journal,
    stock.uow,
    stock.ids,
    new OncePerIntent(new InMemoryGestureIntentLedger(), stock.clock),
  );
  return { ...stock, journal, handler };
}

const line = (sku: string, fromBinId: string, toBinId: string, quantity = 1) => ({
  sku,
  fromBinId,
  toBinId,
  quantity,
});
const command = (lines: ReturnType<typeof line>[], locationId = "w", key = "k") =>
  new MoveBetweenBinsCommand({ locationId, lines }, "staff", key);

describe("MoveBetweenBinsHandler — au bord", () => {
  it("un double clic range une fois : même identifiant, un seul mouvement, un seul fait", async () => {
    const w = world();
    const id = await w.handler.execute(command([line("TEE", "a", "b", 2)]));
    expect(await w.handler.execute(command([line("TEE", "a", "b", 2)]))).toBe(id);
    expect(w.postings.posted).toHaveLength(1);
    expect(w.journal.types()).toEqual(["folie_shop_stock.bins_moved"]);
  });

  it("le fait relie les lignes et leurs mouvements par l'identifiant du geste", async () => {
    const w = world();
    const id = await w.handler.execute(command([line("TEE", "a", "b", 2), line("CAP", "b", "a")]));
    expect(w.postings.posted[0]?.source).toEqual({ type: "bin_move", id });
    expect(w.journal.facts[0]).toMatchObject({
      subjectType: "folie_shop_stock_location",
      subjectId: "w",
      payload: {
        movementSourceId: id,
        lines: [
          { sku: "TEE", fromBinId: "a", toBinId: "b", quantity: 2 },
          { sku: "CAP", fromBinId: "b", toBinId: "a", quantity: 1 },
        ],
      },
    });
  });

  it("une ligne qui ne bouge pas refuse tout le lot : rien n'est écrit, rien n'est tracé", async () => {
    const w = world();
    await expect(
      w.handler.execute(command([line("TEE", "a", "b"), line("CAP", "a", "a")])),
    ).rejects.toBeInstanceOf(SameBinError);
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
  });

  it("refuse un emplacement inconnu sans rien écrire", async () => {
    const w = world();
    await expect(
      w.handler.execute(command([line("TEE", "a", "b")], "nope")),
    ).rejects.toBeInstanceOf(StockLocationNotFoundError);
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
  });

  // La réservation se tient à l'emplacement, pas à l'étagère : ranger une pièce
  // promise ne touche pas à la promesse.
  it("ranger une pièce réservée ne change pas le réservé", async () => {
    const w = world();
    w.reservations.stock("o", "TEE", 5);
    w.reservations.seed(
      StockReservation.place(
        {
          id: "r",
          holder: { type: "cart", id: "c" },
          locationId: "o",
          itemRef: "TEE",
          quantity: 3,
          expiresAt: null,
        },
        new Date(0),
      ),
    );
    await w.handler.execute(command([line("TEE", "a", "b", 5)], "o"));
    expect(w.reservations.reservedAt("o", "TEE")).toBe(3);
    expect(w.postings.posted).toHaveLength(1);
  });
});
