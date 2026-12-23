import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import type { PublishedEvent } from "../event.views";
import type { EventReading } from "../published-event.resolver";
import { EventPage } from "./event-page";

const HOUR_MS = 3_600_000;
const STARTS = Date.now() + 24 * HOUR_MS;
const SALE_URL = "/api/lfd/folie-event/public/events/soiree/sale";

const EVENING: PublishedEvent = {
  slug: "soiree",
  status: "published",
  title: "La Soirée",
  text: null,
  posterUrl: null,
  venue: null,
  sessions: [
    {
      id: "s",
      doorsAt: new Date(STARTS - HOUR_MS).toISOString(),
      startsAt: new Date(STARTS).toISOString(),
      endsAt: new Date(STARTS + HOUR_MS).toISOString(),
    },
  ],
  ticketTypes: [
    { id: "a", name: "Entrée", maxPerOrder: 6 },
    { id: "b", name: "Table", maxPerOrder: 6 },
  ],
};

async function open(event: EventReading) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(EventPage);
  fixture.componentRef.setInput("event", event);
  await fixture.whenStable().catch(() => undefined);
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, http: TestBed.inject(HttpTestingController) };
}

describe("la page d'une soirée", () => {
  it("affiche le prix du moment, et « Complet » sur un tarif sans place", async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(EventPage);
    fixture.componentRef.setInput("event", { kind: "found", event: EVENING });
    fixture.detectChanges();
    TestBed.tick();
    const host: HTMLElement = fixture.nativeElement;
    TestBed.inject(HttpTestingController)
      .expectOne(SALE_URL)
      .flush({
        ticketTypes: [
          { id: "a", priceCents: 2050, remaining: 3 },
          { id: "b", priceCents: 9000, remaining: 0 },
        ],
      });
    await fixture.whenStable();

    const [entry, table] = [...host.querySelectorAll("li")];
    expect(entry?.textContent).toMatch(/20,50\s€/u);
    expect(table?.textContent).toContain("Complet");
    expect(table?.querySelector("button")?.disabled).toBe(true);
  });

  it("dit qu'une soirée absente n'existe pas, sans rien demander", async () => {
    const { host, http } = await open({ kind: "missing" });
    expect(host.textContent).toContain("Page introuvable");
    http.expectNone(SALE_URL);
  });

  it("ne dit pas qu'une soirée n'existe pas quand l'API est en panne", async () => {
    const { host } = await open({ kind: "unreadable" });
    expect(host.textContent).toContain("Réessayez dans une minute");
    expect(host.textContent).not.toContain("Page introuvable");
  });
});
