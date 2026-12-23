import { inject, makeStateKey, REQUEST_CONTEXT, RESPONSE_INIT, TransferState } from "@angular/core";
import type { ResolveFn } from "@angular/router";

import type { PublishedEvent, RenderContext } from "./event.views";

/** L'API n'a pas répondu : la page le dit, et le Worker ne la garde pas. */
export interface UnreadableEvent {
  readonly kind: "unreadable";
}
export interface MissingEvent {
  readonly kind: "missing";
}
export interface FoundEvent {
  readonly kind: "found";
  readonly event: PublishedEvent;
}
export type EventReading = FoundEvent | MissingEvent | UnreadableEvent;

const NOT_FOUND = 404;
const UNAVAILABLE = 503;

/**
 * La soirée d'une page : lue par le Worker au rendu, reprise du HTML par le
 * navigateur. Le statut de la réponse suit la lecture : 404 vrai, 503 en panne.
 */
export const publishedEventResolver: ResolveFn<EventReading> = async (route) => {
  const slug = route.paramMap.get("slug") ?? "";
  const state = inject(TransferState);
  const key = makeStateKey<EventReading>(`event:${slug}`);
  const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext | null;
  const response = inject(RESPONSE_INIT, { optional: true });
  if (context === null) {
    return state.get(key, { kind: "unreadable" });
  }
  const reading = await read(context, slug);
  state.set(key, reading);
  if (response !== null && reading.kind !== "found") {
    response.status = reading.kind === "missing" ? NOT_FOUND : UNAVAILABLE;
  }
  return reading;
};

async function read(context: RenderContext, slug: string): Promise<EventReading> {
  try {
    const event = await context.events.find(slug);
    return event === null ? { kind: "missing" } : { kind: "found", event };
  } catch (error) {
    console.error(`[evenements/${slug}] lecture impossible : ${String(error)}`);
    return { kind: "unreadable" };
  }
}
