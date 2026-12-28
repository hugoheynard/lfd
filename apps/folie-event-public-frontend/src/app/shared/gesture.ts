import { computed, signal } from '@angular/core';

import { refusalOf } from './refusal';

/** Un geste à la fois : en cours, puis réussi ou refusé avec sa phrase. */
export class Gesture {
  private readonly state = signal<{ readonly busy: boolean; readonly refusal: string | null }>({
    busy: false,
    refusal: null,
  });

  readonly busy = computed(() => this.state().busy);
  readonly refusal = computed(() => this.state().refusal);

  /** Vrai si le geste a abouti. Un second appel pendant le premier ne part pas. */
  async run(gesture: () => Promise<unknown>): Promise<boolean> {
    if (this.busy()) {
      return false;
    }
    this.state.set({ busy: true, refusal: null });
    try {
      await gesture();
      this.state.set({ busy: false, refusal: null });
      return true;
    } catch (error) {
      this.state.set({ busy: false, refusal: refusalOf(error) });
      return false;
    }
  }
}
