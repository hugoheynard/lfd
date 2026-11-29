import { computed, signal, type Signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';

/** Une réponse, et la saisie qui l'a demandée. */
interface Keyed<T> {
  readonly key: string;
  readonly value: T;
}

/**
 * **L'aperçu d'un rattrapage, rangé sous la saisie qui l'a demandé** (plan
 * `plan-pointage-avant-facture.md`, § 26 : « Proposer » envoie le `seen` de
 * l'aperçu affiché).
 *
 * La saisie se résume en une clé (`currentKey`, `null` tant qu'elle est
 * incomplète). Un aperçu, une lecture en cours ou un échec ne se montrent que
 * pour la clé affichée : changer une quantité fait disparaître l'aperçu
 * d'avant, et une réponse arrivée après un autre choix est jetée — elle ferait
 * proposer un `seen` qui ne dit pas la saisie.
 */
export class KeyedPreview<V> {
  private readonly reading = signal<Keyed<V> | null>(null);
  private readonly pending = signal<string | null>(null);
  private readonly failure = signal<Keyed<string> | null>(null);

  constructor(private readonly currentKey: Signal<string | null>) {}

  /** L'aperçu de la saisie affichée ; jamais celui d'une saisie quittée. */
  readonly view = computed<V | null>(() => this.shown(this.reading()));

  /** Une lecture est en cours pour la saisie affichée. */
  readonly previewing = computed(() => {
    const key = this.currentKey();
    return key !== null && this.pending() === key;
  });

  /** La lecture de la saisie affichée a échoué (transport, 400, 404) : la phrase du serveur. */
  readonly error = computed<string | null>(() => this.shown(this.failure()));

  /**
   * Lit l'aperçu de la saisie affichée. Ce qui revient n'est rangé que si la
   * saisie n'a pas changé entre-temps.
   */
  async read(load: () => Promise<V>, fallback: string): Promise<void> {
    const key = this.currentKey();
    if (key === null) {
      return;
    }
    this.pending.set(key);
    this.failure.set(null);
    try {
      const value = await load();
      if (this.currentKey() === key) {
        this.reading.set({ key, value });
      }
    } catch (caught) {
      if (this.currentKey() === key) {
        this.failure.set({ key, value: httpErrorMessage(caught, fallback) });
      }
    } finally {
      if (this.pending() === key) {
        this.pending.set(null);
      }
    }
  }

  private shown<T>(keyed: Keyed<T> | null): T | null {
    const key = this.currentKey();
    return key !== null && keyed?.key === key ? keyed.value : null;
  }
}
