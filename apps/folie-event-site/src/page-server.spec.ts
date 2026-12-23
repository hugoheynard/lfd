import type { PublishedEventsReader } from "./app/event.views";
import { FRESH_MS } from "./page-cache";
import { servePage, type PageDependencies } from "./page-server";

const PATH = "/evenements/soiree";
const START = 5_000_000;

function visit(url = `https://hote-quelconque.test${PATH}`): Request {
  return new Request(url);
}

describe("servir une page", () => {
  const kept = new Map<string, Response>();
  let answers: Response[] = [];
  let rendered: string[] = [];
  let now = START;
  let version = "v1";

  const dependencies = (): PageDependencies => ({
    cache: {
      match: (key) => Promise.resolve(kept.get(String(key))?.clone()),
      put: (key, page) => {
        kept.set(String(key), page);
        return Promise.resolve();
      },
    },
    version,
    now,
    render: (path) => {
      rendered.push(path);
      return Promise.resolve(answers.shift() ?? new Response("imprévu", { status: 500 }));
    },
    later: () => undefined,
  });

  beforeEach(() => {
    kept.clear();
    answers = [];
    rendered = [];
    now = START;
    version = "v1";
  });

  it("rend une fois, puis sert la page gardée quels que soient les paramètres", async () => {
    answers = [new Response("un")];
    await servePage(visit(), dependencies());
    const second = await servePage(
      visit(`https://autre.test${PATH}/?utm_source=x`),
      dependencies(),
    );

    expect(await second.text()).toBe("un");
    expect(rendered).toEqual([PATH]);
  });

  it("sert la page d'avant si l'API tombe", async () => {
    answers = [new Response("un"), new Response("panne", { status: 503 })];
    await servePage(visit(), dependencies());
    now += FRESH_MS;
    const rescued = await servePage(visit(), dependencies());

    expect(rescued.status).toBe(200);
    expect(await rescued.text()).toBe("un");
    expect(rescued.headers.get("x-page-from")).toBe("rescue");
  });

  it("ne sert pas la page d'avant si la soirée a été retirée", async () => {
    answers = [new Response("un"), new Response("absente", { status: 404 })];
    await servePage(visit(), dependencies());
    now += FRESH_MS;

    expect((await servePage(visit(), dependencies())).status).toBe(404);
  });

  it("ne sert jamais la page d'une autre version, même en panne", async () => {
    answers = [new Response("un"), new Response("panne", { status: 503 })];
    await servePage(visit(), dependencies());
    version = "v2";

    expect((await servePage(visit(), dependencies())).status).toBe(503);
  });

  it("refuse une écriture", async () => {
    const answer = await servePage(
      new Request(`https://x.test${PATH}`, { method: "POST" }),
      dependencies(),
    );
    expect(answer.status).toBe(405);
  });
});

/** Le type garantit que la page gardée n'a pas de champ pour un prix. */
export type NoPriceInPublishedEvent = "priceCents" extends keyof NonNullable<
  Awaited<ReturnType<PublishedEventsReader["find"]>>
>["ticketTypes"][number]
  ? never
  : true;
export const noPrice: NoPriceInPublishedEvent = true;
