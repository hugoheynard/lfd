import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../../platform/journal/journal.js";
import type { Season } from "../domain/entities/season.js";
import { SeasonNotFoundError } from "../domain/errors/season-errors.js";
import type { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_SUBJECT } from "../domain/season-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre une saison. */
export interface SeasonGesturePorts {
  readonly seasons: SeasonRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

type Detail = Readonly<Record<string, unknown>>;

/** La saison, ou 404. */
export async function requireSeason(seasons: SeasonRepository, id: string): Promise<Season> {
  const season = await seasons.load(id);
  if (season === null) {
    throw new SeasonNotFoundError(id);
  }
  return season;
}

/** Inscrit un fait sur une saison, citée par son code. */
export function inscribe(
  journal: Journal,
  season: Season,
  type: JournalFactType,
  detail: Detail = {},
): Promise<void> {
  return journal.append({
    type,
    subjectType: SEASON_SUBJECT,
    subjectId: season.id,
    payload: { subjectLabel: season.code, ...detail },
  });
}

/**
 * Le cycle des gestes simples sur une saison : charger, muter par une méthode
 * de l'agrégat, enregistrer et journaliser, dans une transaction.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateSeason(
  ports: SeasonGesturePorts,
  seasonId: string,
  type: JournalFactType,
  mutate: (season: Season) => Detail | null,
): Promise<void> {
  await ports.uow.run(async () => {
    const season = await requireSeason(ports.seasons, seasonId);
    const detail = mutate(season);
    if (detail !== null) {
      await ports.seasons.save(season);
      await inscribe(ports.journal, season, type, detail);
    }
  });
}
