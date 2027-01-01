import {
  findPublishedPage,
  listPublishedAddresses,
  listUpcomingEvents,
} from "../published-event-pages";

/** Un conteneur qui répond toujours pareil, et retient ce qu'on lui a demandé. */
function backend(status: number, body: unknown = {}) {
  const asked: Request[] = [];
  const ask = (request: Request) => {
    asked.push(request);
    return Promise.resolve(Response.json(body, { status }));
  };
  return { ask, asked };
}

describe("Le point d'entrée du site de Folie Events", () => {
  it("fabrique sa requête : une lecture, sans IP ni cookie", async () => {
    const { ask, asked } = backend(200, { slug: "soiree" });
    expect(await findPublishedPage(ask, "soiree")).toEqual({ slug: "soiree" });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.method).toBe("GET");
    expect(new URL(asked[0]?.url ?? "").pathname).toBe("/folie-event/public/events/soiree");
    expect([...(asked[0]?.headers.keys() ?? [])]).toEqual(["accept"]);
  });

  it.each([
    "../../admin/companies",
    "soiree/availability",
    "soiree?x=1",
    "Soiree",
    "%61",
    "",
    "-a",
    "a".repeat(81),
  ])("ne demande rien pour « %s »", async (slug) => {
    const { ask, asked } = backend(200);
    expect(await findPublishedPage(ask, slug)).toBeNull();
    expect(asked).toEqual([]);
  });

  it("rend null sur un 404, et lève sur une panne : l'absence n'est pas une panne", async () => {
    expect(await findPublishedPage(backend(404).ask, "soiree")).toBeNull();
    await expect(findPublishedPage(backend(500).ask, "soiree")).rejects.toThrow("500");
    await expect(findPublishedPage(backend(429).ask, "soiree")).rejects.toThrow("429");
  });

  it("lit les soirées de l'accueil, et lève si elles ne se lisent pas", async () => {
    const { ask, asked } = backend(200, [{ slug: "a" }]);
    expect(await listUpcomingEvents(ask)).toEqual([{ slug: "a" }]);
    expect(new URL(asked[0]?.url ?? "").pathname).toBe("/folie-event/public/events");
    await expect(listUpcomingEvents(backend(500).ask)).rejects.toThrow("500");
  });

  it("lit la liste des adresses, et lève si elle ne se lit pas", async () => {
    const { ask, asked } = backend(200, ["a", "b"]);
    expect(await listPublishedAddresses(ask)).toEqual(["a", "b"]);
    expect(new URL(asked[0]?.url ?? "").pathname).toBe("/folie-event/public/event-addresses");
    await expect(listPublishedAddresses(backend(404).ask)).rejects.toThrow("404");
  });
});
