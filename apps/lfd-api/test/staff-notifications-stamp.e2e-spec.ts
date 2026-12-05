/**
 * **Le numéro de la cloche sous estampille** — gardé sous le sujet
 * `staff-notifications`, poussé par l'écoute : il ne se relit que quand une
 * notification arrive, disparaît ou est lue.
 */
import { PgStampFeed } from "../src/platform/cache/pg-stamp-feed.js";
import { runWithRequestContext } from "../src/platform/context/request-context.store.js";
import { Clock } from "../src/platform/time/clock.js";
import { StaffNotificationsVersionReader } from "../src/staff/notifications/domain/ports/staff-notifications-version.reader.js";
import { bootstrapE2e, daysAgo, type E2eContext } from "./e2e-harness.js";

const WAIT_MS = 5_000;
const POLL_MS = 20;

let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const feed = ctx.app.get(PgStampFeed);
  await until(() => feed.status().state === "healthy");
});

async function until(condition: () => boolean): Promise<void> {
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if (condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** Attend que l'écoute ait reçu l'estampille courante de la cloche. */
async function delivered(): Promise<void> {
  const rows = await ctx.prisma.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "public"."cache_stamps"
    WHERE subject = 'staff-notifications' AND scope = ''
  `;
  const target = rows[0]?.value ?? -1n;
  const feed = ctx.app.get(PgStampFeed);
  await until(() => BigInt(feed.latest("staff-notifications") ?? "-1") >= target);
}

/** Le numéro, lu comme la porte des versions le lit : dans une requête. */
function version(): Promise<number> {
  return runWithRequestContext({ now: ctx.app.get(Clock).now(), traceId: "e2e-cloche" }, () =>
    ctx.app.get(StaffNotificationsVersionReader).versionOf(),
  );
}

async function notify(): Promise<string> {
  sequence += 1;
  const id = `notif_cloche_${String(sequence)}`;
  await ctx.prisma.staffNotification.create({
    data: {
      id,
      kind: "alert.account",
      subject: "Un compte à regarder",
      body: "Une ligne",
      link: "/comptes-clients",
      idempotencyKey: `notification:${id}`,
      occurredAt: new Date(daysAgo(1)),
    },
  });
  return id;
}

describe("le numéro de la cloche, sous estampille", () => {
  it("une notification qui arrive change le numéro", async () => {
    await notify();
    await delivered();
    const before = await version();

    await notify();
    await delivered();

    expect(await version()).not.toBe(before);
  });

  it("une notification lue change le numéro", async () => {
    const id = await notify();
    await delivered();
    const before = await version();

    await ctx.prisma.staffNotification.update({
      where: { id },
      data: { readAt: new Date(daysAgo(0)), readBy: "staff_e2e" },
    });
    await delivered();

    expect(await version()).not.toBe(before);
  });

  it("rien ne bouge : le même numéro, sans relire la table", async () => {
    await notify();
    await delivered();
    const first = await version();
    // La table changée par-dessous, sans que l'estampille bouge : un numéro
    // relu en base le verrait ; un numéro gardé ne le voit pas.
    await ctx.prisma.$executeRaw`
      ALTER TABLE "public"."staff_notifications" DISABLE TRIGGER USER
    `;
    try {
      await notify();
      expect(await version()).toBe(first);
    } finally {
      await ctx.prisma.$executeRaw`
        ALTER TABLE "public"."staff_notifications" ENABLE TRIGGER USER
      `;
    }
  });
});
