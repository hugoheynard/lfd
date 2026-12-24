import { Injectable } from "@nestjs/common";

import type { CompanyScope } from "../../access/domain/company-scope.js";
import { choiceOf, EventChoiceReader } from "../../event/application/event-choices.js";
import { assertPostersKnown } from "../../posters/application/poster-support.js";
import { PosterLibrary } from "../../posters/domain/poster-library.js";
import { ThemeNotFoundError } from "../../theme/domain/errors/theme-errors.js";
import { ThemeReader } from "../../theme/domain/ports/theme.reader.js";
import { VenueNotFoundError } from "../../venue/domain/errors/venue-errors.js";
import type { PlanChanges, RecurringChoices } from "../domain/entities/recurring-plan.js";
import type { RecurringSettingsInput } from "../domain/entities/recurring-settings.js";
import type { SlotInput } from "../domain/entities/recurring-slots.js";

/** Un créneau et sa rotation, vide si aucune de ses dates n'a de thème. */
export interface SlotPayload extends SlotInput {
  readonly themeIds: readonly string[];
}

/** Ce que l'écran envoie : les réglages, le lieu et les créneaux. */
export interface RecurringPlanPayload extends RecurringSettingsInput {
  readonly venueId: string;
  readonly slots: readonly SlotPayload[];
}

/** Le lieu et les thèmes qu'un rendez-vous cite, lus dans le périmètre de la personne. */
@Injectable()
export class RecurringChoiceReader {
  constructor(
    private readonly choices: EventChoiceReader,
    private readonly themes: ThemeReader,
    private readonly library: PosterLibrary,
  ) {}

  /**
   * Un même thème peut revenir dans la rotation.
   *
   * @throws {UnknownPosterError} une affiche qui n'est pas à la médiathèque.
   * @throws {VenueNotFoundError} inconnu, ou hors périmètre.
   * @throws {ThemeNotFoundError} inconnu, ou hors périmètre.
   */
  async read(
    { venueId, posterUrl, slots }: Pick<RecurringPlanPayload, "venueId" | "posterUrl" | "slots">,
    scope: CompanyScope,
  ): Promise<RecurringChoices> {
    await assertPostersKnown(this.library, [posterUrl, ...slots.map((slot) => slot.posterUrl)]);
    const venue = choiceOf(await this.choices.venue(venueId, scope));
    if (venue === null) {
      throw new VenueNotFoundError();
    }
    const found = await this.themes.among(
      [...new Set(slots.flatMap(({ themeIds }) => themeIds))],
      scope,
    );
    const byId = new Map(found.map((theme) => [theme.id, choiceOf(theme)]));
    const chosen = (id: string) => {
      const choice = byId.get(id) ?? null;
      if (choice === null) {
        throw new ThemeNotFoundError();
      }
      return choice;
    };
    return { venue, rotations: slots.map(({ themeIds }) => themeIds.map(chosen)) };
  }

  /** Les mêmes changements, le lieu et les thèmes dits par leur nom. */
  async named(
    {
      venueId,
      periods,
      exceptions,
      slots,
      slotTexts,
      rotation,
      ticketTypes,
      ...changes
    }: PlanChanges,
    scope: CompanyScope,
  ): Promise<Readonly<Record<string, unknown>>> {
    const venueName = async (id: string) => (await this.choices.venue(id, scope))?.name ?? null;
    const cited = rotation === undefined ? [] : [...rotation.from, ...rotation.to];
    const themes = new Map(
      (await this.themes.among([...new Set(cited)], scope)).map(({ id, name }) => [id, name]),
    );
    const said = (ids: readonly string[]) =>
      listed(
        ids.map((id) => themes.get(id) ?? id),
        ", ",
      );
    return {
      ...changes,
      ...(venueId === undefined
        ? {}
        : { venue: { from: await venueName(venueId.from), to: await venueName(venueId.to) } }),
      ...(rotation === undefined
        ? {}
        : { themes: { from: said(rotation.from), to: said(rotation.to) } }),
      ...(slots === undefined
        ? {}
        : { slots: { from: listed(slots.from, " ; "), to: listed(slots.to, " ; ") } }),
      ...(periods === undefined
        ? {}
        : { periods: { from: listed(periods.from, ", "), to: listed(periods.to, ", ") } }),
      ...(exceptions === undefined
        ? {}
        : {
            exceptions: {
              from: listed(exceptions.from, ", "),
              to: listed(exceptions.to, ", "),
            },
          }),
      ...(slotTexts === undefined
        ? {}
        : {
            slotTexts: { from: listed(slotTexts.from, " ; "), to: listed(slotTexts.to, " ; ") },
          }),
      ...(ticketTypes === undefined
        ? {}
        : {
            ticketTypes: {
              from: listed(ticketTypes.from, " ; "),
              to: listed(ticketTypes.to, " ; "),
            },
          }),
    };
  }
}

function listed(values: readonly string[], separator: string): string | null {
  return values.length === 0 ? null : values.join(separator);
}
