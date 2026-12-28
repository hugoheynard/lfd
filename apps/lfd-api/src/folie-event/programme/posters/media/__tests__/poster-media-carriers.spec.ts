import { ScopedJournal } from "../../../../../platform/journal/scoped-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import { EventRepository } from "../../../event/domain/ports/event.repository.js";
import { RecurringEventRepository } from "../../../recurring/domain/ports/recurring-event.repository.js";
import { Theme } from "../../../theme/domain/entities/theme.js";
import { ThemeRepository } from "../../../theme/domain/ports/theme.repository.js";
import { PosterCarriers, type PosterCarrier } from "../../domain/poster-carriers.js";
import { PosterOfAnotherCompanyError } from "../../domain/poster-errors.js";
import { PosterMediaCarriers } from "../poster-media-carriers.js";

const OLD = "https://media.test/old.webp";
const NEW = "https://media.test/new.webp";
const AT = new Date(0);

/** Délivre un laissez-passer, sans rien tracer. */
class TicketDesk extends ScopedJournal<never> {
  protected record(): Promise<void> {
    return Promise.reject(new Error("rien à tracer ici"));
  }
}

class Themes extends ThemeRepository {
  readonly rows = new Map<string, Theme>();
  load(id: string, scope: CompanyScope): Promise<Theme | null> {
    const theme = this.rows.get(id);
    return Promise.resolve(
      theme !== undefined && scope.includes(theme.legalEntityId) ? theme : null,
    );
  }
  save(theme: Theme): Promise<void> {
    this.rows.set(theme.id, theme);
    return Promise.resolve();
  }
}

/** Aucun événement ici : les e2e éprouvent leur affiche. */
class NoEvents extends EventRepository {
  load(): Promise<null> {
    return Promise.resolve(null);
  }
  loadAll(): Promise<readonly []> {
    return Promise.resolve([]);
  }
  save(): Promise<void> {
    return Promise.reject(new Error("aucun événement à écrire"));
  }
  saveStandings(): Promise<void> {
    return this.save();
  }
}

/** Aucun événement récurrent non plus : son affiche est éprouvée sur l'agrégat et en e2e. */
class NoRecurringEvents extends RecurringEventRepository {
  load(): Promise<null> {
    return Promise.resolve(null);
  }
  insert(): Promise<void> {
    return Promise.reject(new Error("aucun événement récurrent à écrire"));
  }
  savePlan(): Promise<void> {
    return this.insert();
  }
  saveCalendar(): Promise<void> {
    return this.insert();
  }
}

class Showing extends PosterCarriers {
  constructor(private readonly themes: Themes) {
    super();
  }
  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const counts = await Promise.all(
      urls.map(async (url) => [url, (await this.showing(url)).length] as const),
    );
    return new Map(counts.filter(([, count]) => count > 0));
  }
  showing(url: string): Promise<readonly PosterCarrier[]> {
    return Promise.resolve(
      [...this.themes.rows.values()]
        .filter((theme) => theme.posterUrl === url)
        .map(({ id, name, legalEntityId }) => ({
          kind: "theme" as const,
          id,
          label: name,
          legalEntityId,
        })),
    );
  }
}

/** Marie gère Les Arcs, l'admin les deux, personne d'autre rien. */
class Scopes extends CompanyScopes {
  of(staffUserId: string): Promise<CompanyScope> {
    const companies = { marie: ["arcs"], admin: ["arcs", "isere"] }[staffUserId] ?? [];
    return Promise.resolve(CompanyAccess.restore(staffUserId, companies).scope());
  }
}

function world() {
  const themes = new Themes();
  for (const [id, legalEntityId, name] of [
    ["t1", "arcs", "Années 80"],
    ["t2", "isere", "Soirée secrète"],
  ] as const) {
    themes.rows.set(id, Theme.declare({ id, legalEntityId }, { name, posterUrl: OLD, text: null }));
  }
  return {
    themes,
    carriers: new PosterMediaCarriers(
      new Showing(themes),
      new Scopes(),
      themes,
      new NoEvents(),
      new NoRecurringEvents(),
      new FixedClock(AT),
    ),
  };
}

describe("PosterMediaCarriers", () => {
  it("compte les affiches de toutes les sociétés", async () => {
    expect(await world().carriers.usesOf([OLD, NEW])).toEqual(new Map([[OLD, 2]]));
  });

  it("nomme les siennes, et dit l'autre sans nom ni identifiant", async () => {
    const seen = await world().carriers.carriersOf(OLD, "marie");
    expect(seen.map(({ kind }) => kind)).toEqual(["folie_event_theme", "restricted"]);
    expect(JSON.stringify(seen)).not.toMatch(/secrète|t2|isere/u);
  });

  it("refuse le remplacement qui changerait l'affiche d'une autre société, sans rien toucher", async () => {
    const { carriers, themes } = world();
    const ticket = new TicketDesk().untraced("test");
    await expect(
      carriers.repoint({ from: OLD, to: NEW, staffId: "marie", at: AT }, ticket),
    ).rejects.toThrow(PosterOfAnotherCompanyError);
    expect(themes.rows.get("t1")?.posterUrl).toBe(OLD);
  });

  it("repointe quand la personne gère toutes les sociétés concernées", async () => {
    const { carriers, themes } = world();
    const ticket = new TicketDesk().untraced("test");
    expect(await carriers.repoint({ from: OLD, to: NEW, staffId: "admin", at: AT }, ticket)).toBe(
      2,
    );
    expect(themes.rows.get("t2")?.posterUrl).toBe(NEW);
  });
});
