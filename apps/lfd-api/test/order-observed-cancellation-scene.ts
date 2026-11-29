import type { ObservedCancellationCause } from "@lfd/contracts";

import {
  ObservedOrderClosure,
  type ObservedClosurePreview,
  type ObservedClosureRequest,
} from "../src/lafoliecoffee/orders/cancellation/domain/ports/observed-order-closure.js";
import { runWithRequestContext } from "../src/platform/context/request-context.store.js";
import { newTraceId } from "../src/platform/context/trace-context.js";
import { Clock } from "../src/platform/time/clock.js";
import { E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";
import { freshIntent } from "./intent-key.js";

/**
 * **L'annulation constatée, appelée par son port** (`plan-pointage-avant-facture.md`,
 * § 29 V1) : aucune route ne l'expose encore — la surcouche de validation
 * (V2) l'appellera. Le port est résolu dans l'app du harnais, et chaque appel
 * tourne dans un contexte de requête dont l'acteur est le staff des e2e,
 * comme le ferait la route : l'horloge du geste est celle de ce contexte.
 */

export function observedClosure(ctx: E2eContext): ObservedOrderClosure {
  return ctx.app.get(ObservedOrderClosure, { strict: false });
}

/** Un geste dans un contexte de requête — à l'instant `now`, ou maintenant. */
export function asStaff<T>(ctx: E2eContext, work: () => Promise<T>, now?: Date): Promise<T> {
  const seed = {
    now: now ?? ctx.app.get(Clock).now(),
    traceId: newTraceId(),
    actor: { type: "staff", id: E2E_STAFF_ID },
  } as const;
  return runWithRequestContext(seed, work);
}

export interface ObservedOptions {
  readonly keptOrderId?: string | null;
  readonly notifyCustomer?: boolean;
  readonly now?: Date;
  readonly intentKey?: string;
}

/** L'aperçu, tel que l'écran le demanderait. */
export function previewObserved(
  ctx: E2eContext,
  orderId: string,
  cause: ObservedCancellationCause,
  options: ObservedOptions = {},
): Promise<ObservedClosurePreview> {
  return asStaff(
    ctx,
    () => observedClosure(ctx).preview(orderId, cause, options.keptOrderId ?? null),
    options.now,
  );
}

/** Le geste, avec un `seen` donné — celui d'un aperçu, ou un autre. */
export function closeObserved(
  ctx: E2eContext,
  request: Omit<ObservedClosureRequest, "intent" | "staffUserId" | "reasonText"> &
    Partial<Pick<ObservedClosureRequest, "intent" | "reasonText">>,
  now?: Date,
): Promise<void> {
  return asStaff(
    ctx,
    () =>
      observedClosure(ctx).close({
        reasonText: "Constaté au pointage",
        staffUserId: E2E_STAFF_ID,
        intent: { actorId: E2E_STAFF_ID, key: freshIntent() },
        ...request,
      }),
    now,
  );
}

/**
 * L'aperçu, puis le geste avec le `seen` qu'il a montré — le chemin normal.
 *
 * @throws si l'aperçu refuse : la suite qui l'appelle attend une commande constatable.
 */
export async function observeAndClose(
  ctx: E2eContext,
  orderId: string,
  cause: ObservedCancellationCause,
  options: ObservedOptions = {},
): Promise<ObservedClosurePreview> {
  const preview = await previewObserved(ctx, orderId, cause, options);
  if (preview.kind !== "closable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  await closeObserved(
    ctx,
    {
      orderId,
      cause,
      keptOrderId: options.keptOrderId ?? null,
      notifyCustomer: options.notifyCustomer ?? false,
      seen: preview.outcome.seen,
      ...(options.intentKey === undefined
        ? {}
        : { intent: { actorId: E2E_STAFF_ID, key: options.intentKey } }),
    },
    options.now,
  );
  return preview;
}

/** Ce que la commande porte de l'annulation, tel que la base l'a écrit. */
export function cancellationRowOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      status: true,
      cancelledBy: true,
      cancelledByKind: true,
      cancellationObservedCause: true,
      cancellationKeptOrderId: true,
    },
  });
}
