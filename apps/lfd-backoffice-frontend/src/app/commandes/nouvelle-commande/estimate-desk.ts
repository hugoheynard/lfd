import { signal, type Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type {
  AdminOrderEstimateAmountsView,
  AdminOrderEstimateView,
} from '@lfd/backoffice-contracts';
import { catchError, firstValueFrom, type Observable, of } from 'rxjs';

import { boundedEstimate } from './bounded-read';
import {
  ESTIMATE_FAILED,
  estimatesOf,
  failedEstimateOf,
  type EstimateRequest,
} from './order-estimate';

/** Une réponse du serveur, et la saisie à laquelle elle répond. */
interface Answer {
  readonly key: string;
  readonly view: AdminOrderEstimateView;
}

/**
 * **Le devis de la saisie en cours** : le dernier reçu, et s'il répond encore à
 * ce qui est à l'écran. Une demande finit toujours, par une réponse ou par un
 * échec DIT : sans total, la commande ne part pas, et l'équipe doit savoir
 * pourquoi et comment en sortir.
 *
 * Une instance par écran, créée dans son contexte d'injection. Rien n'est
 * calculé ici : chaque montant vient du serveur.
 */
export class EstimateDesk<P> {
  private readonly answer = signal<Answer | null>(null);
  private readonly request: Signal<EstimateRequest<P> | null>;
  private readonly ask: (payload: P) => Observable<AdminOrderEstimateView>;

  constructor(
    request: Signal<EstimateRequest<P> | null>,
    ask: (payload: P) => Observable<AdminOrderEstimateView>,
  ) {
    this.request = request;
    this.ask = ask;
    let asked = '';
    estimatesOf(toObservable(request), (payload, key) => {
      asked = key;
      return this.boundedAsk(payload);
    })
      .pipe(takeUntilDestroyed())
      .subscribe((view) => {
        this.answer.set(view === null ? null : { key: asked, view });
      });
  }

  /** Le dernier devis, gardé jusqu'au suivant ; `null` quand la saisie n'en compose pas. */
  view(): AdminOrderEstimateView | null {
    return this.answer()?.view ?? null;
  }

  /** Répond-il à la saisie COURANTE ? Son total est celui qui part comme total vu. */
  ready(): boolean {
    const request = this.request();
    return request !== null && this.answer()?.key === request.key;
  }

  /** Le montant de la saisie courante n'est pas venu : « Recalculer » est la sortie. */
  failed(): boolean {
    return this.ready() && this.view()?.refusal?.code === ESTIMATE_FAILED;
  }

  /**
   * Redemande le devis de la saisie courante et l'attend : le flux ordinaire ne
   * redemande rien tant qu'elle ne change pas, et c'est le serveur qui a bougé,
   * ou qui n'a pas répondu. `null` : pas de montant, ou la saisie a changé
   * pendant l'attente — la réponse est alors jetée.
   */
  async refresh(): Promise<AdminOrderEstimateAmountsView | null> {
    const request = this.request();
    if (request === null) {
      return null;
    }
    this.answer.set(null);
    const view = await firstValueFrom(this.boundedAsk(request.payload));
    if (this.request()?.key !== request.key) {
      return null;
    }
    this.answer.set({ key: request.key, view });
    return view.amounts;
  }

  private boundedAsk(payload: P): Observable<AdminOrderEstimateView> {
    return boundedEstimate(this.ask(payload)).pipe(
      catchError((error: unknown) => of(failedEstimateOf(error))),
    );
  }
}
