import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import { DateNotRewritableError, HandEditedDateError } from "../errors/event-errors.js";
import { assertQuotasHold, saysTheSame, withKeptIds, type EventContent } from "./event-content.js";
import { detailsChanges } from "./event-details.js";
import { standingAfter, type SetAsideReason } from "./event-lifecycle.js";
import type { ThemeCopy } from "./event-origin.js";
import type { EventState } from "./event-state.js";

/**
 * **Ce qu'un rendez-vous peut faire à sa date** (`plan-e1.md`, § 5.5). Il ne
 * réécrit qu'un brouillon que personne n'a retouché, sauf confirmation.
 */

export interface EvenIfEdited {
  /** La personne a vu que la date était retouchée, et confirme. */
  readonly evenIfEdited: boolean;
}

/** Comment la date se nomme dans un refus. */
interface Named {
  readonly title: string;
  readonly label: string;
}

/**
 * L'écarte. Son contenu et son numéro restent. Déjà écartée, elle prend la
 * nouvelle raison : un jour sorti de la période, puis revenu, peut être sauté.
 *
 * @throws {HandEditedDateError} elle a été retouchée, et personne ne l'a confirmé.
 * @throws {DateNotRewritableError} elle est publiée, suspendue ou annulée.
 */
export function dateSetAside(
  state: EventState,
  named: Named,
  archiveReason: SetAsideReason,
  { evenIfEdited }: EvenIfEdited,
): EventState {
  const { standing } = state;
  if (standing.status === "archived") {
    return advanced(state, { standing: { ...standing, archiveReason } });
  }
  assertRewritable(state, named);
  if (isEdited(state) && !evenIfEdited) {
    throw new HandEditedDateError(named.label);
  }
  return advanced(state, {
    standing: standingAfter(standing, "archive", named.title, { archiveReason }),
  });
}

/**
 * La remet aux réglages du rendez-vous. `null` : elle disait déjà cela.
 *
 * @throws {HandEditedDateError} elle a été retouchée : le rendez-vous n'y touche plus.
 * @throws {DateNotRewritableError} elle n'est plus en brouillon.
 */
export function dateRewritten(
  state: EventState,
  named: Named,
  content: EventContent,
): EventState | null {
  assertRewritable(state, named);
  if (isEdited(state)) {
    throw new HandEditedDateError(named.label);
  }
  const next = followed(state, content);
  return saysTheSame(state.content, next) ? null : advanced(state, { content: next });
}

/** Ranime une date écartée, aux réglages du moment ; retouchée, elle revient telle quelle. */
export function dateBroughtBack(
  state: EventState,
  { title }: Named,
  content: EventContent,
): EventState {
  return advanced(state, {
    content: isEdited(state) ? state.content : followed(state, content),
    standing: standingAfter(state.standing, "restore", title),
  });
}

/**
 * Recopie l'affiche et le texte d'un thème. `null` : rien ne change, ou elle est
 * retouchée et garde son contenu, ou elle est écartée et le prendra en revenant.
 *
 * @throws {DateNotRewritableError} elle est publiée, suspendue ou annulée.
 */
export function dateWithTheme(
  state: EventState,
  named: Named,
  { themeId, posterUrl, text }: ThemeCopy<LocalizedText>,
  { evenIfEdited }: EvenIfEdited,
): EventState | null {
  const before = state.content.details;
  const details = { ...before, themeId, posterUrl, text };
  if (state.standing.status === "archived" || detailsChanges(before, details) === null) {
    return null;
  }
  assertRewritable(state, named);
  return isEdited(state) && !evenIfEdited
    ? null
    : advanced(state, { content: { ...state.content, details } });
}

function followed(state: EventState, content: EventContent): EventContent {
  assertQuotasHold(content);
  return withKeptIds(state.content, content);
}

function isEdited({ origin }: EventState): boolean {
  return origin?.handEdited ?? false;
}

function assertRewritable({ standing }: EventState, { label }: Named): void {
  if (standing.status !== "draft") {
    throw new DateNotRewritableError(label, standing.status);
  }
}

function advanced(state: EventState, change: Partial<Omit<EventState, "version">>): EventState {
  return { ...state, ...change, version: state.version + 1 };
}
