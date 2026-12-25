import type { Injector, Signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, firstValueFrom, of, timeout } from 'rxjs';

/**
 * Le délai au bout duquel une garde cesse d'attendre `/me`. Passé, elle laisse
 * passer : l'écran sait dire qu'il n'a pas pu lire le compte, une garde qui
 * pendrait ne dirait rien. Exporté pour que les suites s'accordent ce temps.
 */
export const WORKSPACE_WAIT_MS = 8_000;

/** Attend que `/me` ait dit l'espace — au plus {@link WORKSPACE_WAIT_MS}. */
export async function workspaceKnown(
  workspace: Signal<string | null>,
  injector: Injector,
): Promise<void> {
  if (workspace() !== null) {
    return;
  }
  await firstValueFrom(
    toObservable(workspace, { injector }).pipe(
      filter((current) => current !== null),
      timeout(WORKSPACE_WAIT_MS),
      catchError(() => of(null)),
    ),
  );
}
