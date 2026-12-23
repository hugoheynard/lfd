import { HttpErrorResponse, type HttpResourceRef } from '@angular/common/http';
import { computed, linkedSignal, type Signal } from '@angular/core';

import { refusalOf } from '../refusal';

const NOT_FOUND = 404;

/**
 * La dernière vue lue avec ce jeton. Une relecture qui échoue la laisse à
 * l'écran : sans elle, un lien qu'on vient de créer disparaîtrait avec la
 * section. Un 404, lui, dit que la vue n'existe plus.
 */
export function lastRead<T>(
  reading: HttpResourceRef<T | undefined>,
  token: Signal<string | null>,
): Signal<T | null> {
  interface Read {
    readonly token: string | null;
    readonly view: T | null;
  }
  const kept = linkedSignal<Read & { readonly gone: boolean }, Read>({
    source: () => ({
      token: token(),
      view: reading.hasValue() ? (reading.value() ?? null) : null,
      gone: isNotFound(reading.error()),
    }),
    computation: (now, previous) =>
      now.gone || now.view !== null || previous?.value.token !== now.token ? now : previous.value,
  });
  return computed(() => kept().view);
}

export const isNotFound = (error: unknown): boolean =>
  error instanceof HttpErrorResponse && error.status === NOT_FOUND;

/** La phrase d'une lecture en panne ; `null` si elle a abouti, ou s'il n'y a rien à lire. */
export function readingFailure(error: unknown): string | null {
  return error === undefined || isNotFound(error) ? null : refusalOf(error);
}
