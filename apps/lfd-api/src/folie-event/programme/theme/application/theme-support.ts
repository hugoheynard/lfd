import type { ProgrammeDesk, ProgrammeFact } from "../../shared/application/programme-desk.js";
import type { Theme } from "../domain/entities/theme.js";
import { ThemeNotFoundError } from "../domain/errors/theme-errors.js";
import type { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_SUBJECT } from "../domain/theme-facts.js";

/** Le fait d'un geste sur un thème. */
export function themeFact(
  theme: Theme,
  type: ProgrammeFact["type"],
  details?: Readonly<Record<string, unknown>>,
): ProgrammeFact {
  return {
    type,
    subjectType: THEME_SUBJECT,
    subjectId: theme.id,
    subjectLabel: theme.name,
    legalEntityId: theme.legalEntityId,
    ...(details === undefined ? {} : { details }),
  };
}

/** Charge, mute par `work`, enregistre et journalise ; un geste sans effet n'écrit rien. */
export async function changeTheme(
  ports: { readonly desk: ProgrammeDesk; readonly themes: ThemeRepository },
  target: { readonly id: string; readonly staffUserId: string },
  work: (theme: Theme) => ProgrammeFact | null,
): Promise<void> {
  const scope = await ports.desk.scopeOf(target.staffUserId);
  await ports.desk.write(async () => {
    const theme = await ports.themes.load(target.id, scope);
    if (theme === null) {
      throw new ThemeNotFoundError();
    }
    const fact = work(theme);
    if (fact !== null) {
      await ports.themes.save(theme, scope);
    }
    return fact;
  });
}
