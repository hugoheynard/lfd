import { runWithRequestContext } from "../../context/request-context.store.js";
import { RequestStamps } from "../request-stamps.js";
import { InMemoryStampSource, ManualStampFeed, ManualWriteSignal } from "./cache-doubles.js";

const NOW = new Date(0);

function inRequest<T>(work: () => Promise<T>): Promise<T> {
  return runWithRequestContext({ now: NOW, traceId: "t" }, work);
}

function setup(): {
  readonly source: InMemoryStampSource;
  readonly feed: ManualStampFeed;
  readonly signal: ManualWriteSignal;
  readonly stamps: RequestStamps;
} {
  const source = new InMemoryStampSource();
  const feed = new ManualStampFeed();
  const signal = new ManualWriteSignal();
  source.stamps.set("staff", "4");
  source.stamps.set("companies", "9");
  feed.stamps.set("staff", "4");
  feed.stamps.set("companies", "9");
  const stamps = new RequestStamps(
    source,
    signal,
    () => ["staff", "companies"],
    feed,
    (subject) => (subject === "staff" ? "pushed" : "per-request"),
  );
  return { source, feed, signal, stamps };
}

describe("RequestStamps — le régime poussé", () => {
  it("un sujet poussé prend l'estampille de l'écoute saine, sans rien lire", async () => {
    const { source, stamps } = setup();
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("4");
    expect(source.reads).toEqual([]);
  });

  it("écoute douteuse : le sujet poussé relit par requête", async () => {
    const { source, feed, stamps } = setup();
    feed.healthy = false;
    source.stamps.set("staff", "5");
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("5");
    expect(source.reads).toHaveLength(1);
  });

  it("un sujet par requête ignore l'écoute, même saine", async () => {
    const { source, feed, stamps } = setup();
    feed.stamps.set("companies", "1");
    expect(await inRequest(() => stamps.stampOf("companies"))).toBe("9");
    expect(source.reads).toHaveLength(1);
  });

  it("sa propre écriture : relue en base, et chaque requête relit jusqu'à la notification", async () => {
    const { source, feed, signal, stamps } = setup();
    source.stamps.set("staff", "5");
    const first = await inRequest(async () => {
      signal.write();
      return stamps.stampOf("staff");
    });
    expect(first).toBe("5");
    // Requête suivante, sans écriture : la notification n'est pas arrivée.
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("5");
    expect(source.reads).toHaveLength(2);
    // La notification arrive : la marque tombe, plus aucune lecture.
    feed.stamps.set("staff", "5");
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("5");
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("5");
    expect(source.reads).toHaveLength(2);
  });

  it("une écriture étrangère au sujet ne laisse AUCUNE marque durable", async () => {
    const { source, signal, stamps } = setup();
    // Écriture ailleurs : l'estampille en base est celle que l'écoute connaît.
    expect(
      await inRequest(async () => {
        signal.write();
        return stamps.stampOf("staff");
      }),
    ).toBe("4");
    expect(source.reads).toHaveLength(1);
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("4");
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("4");
    expect(source.reads).toHaveLength(1);
  });

  it("un minimum exigé se compare en BigInt : 10 atteint 9", async () => {
    const { source, feed, signal, stamps } = setup();
    feed.stamps.set("staff", "8");
    source.stamps.set("staff", "9");
    await inRequest(async () => {
      signal.write();
      return stamps.stampOf("staff");
    });
    feed.stamps.set("staff", "10");
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("10");
    expect(source.reads).toHaveLength(1);
  });

  it("forget() efface les minimums exigés", async () => {
    const { source, signal, stamps } = setup();
    source.stamps.set("staff", "5");
    await inRequest(async () => {
      signal.write();
      return stamps.stampOf("staff");
    });
    stamps.forget();
    expect(await inRequest(() => stamps.stampOf("staff"))).toBe("4");
    expect(source.reads).toHaveLength(1);
  });
});
