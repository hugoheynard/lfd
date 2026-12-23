import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldTextareaComponent } from 'fold-ng';

type Outcome = 'copied' | 'by-hand';

/**
 * **Donner un message à quelqu'un** : le copier, ou ouvrir le partage du
 * téléphone s'il en a un. Un navigateur qui refuse la copie montre le texte, à
 * prendre à la main.
 */
@Component({
  selector: 'app-share-text',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldTextareaComponent],
  templateUrl: './share-text.html',
  styleUrl: './share-text.scss',
})
export class ShareText {
  private readonly navigator = inject(DOCUMENT).defaultView?.navigator;

  readonly text = input.required<string>();
  readonly copyLabel = input('Copier le message');
  /** Faux : copier seulement. */
  readonly shareable = input(true);

  /** Un autre texte n'est pas encore copié. */
  protected readonly outcome = linkedSignal<string, Outcome | null>({
    source: this.text,
    computation: () => null,
  });
  protected readonly canShare = computed(
    () => this.shareable() && this.navigator !== undefined && 'share' in this.navigator,
  );

  protected async copy(): Promise<void> {
    try {
      await this.navigator?.clipboard.writeText(this.text());
      this.outcome.set('copied');
    } catch {
      this.outcome.set('by-hand');
    }
  }

  protected async share(): Promise<void> {
    try {
      await this.navigator?.share({ text: this.text() });
    } catch (error) {
      // Refermer le partage n'est pas un échec.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.outcome.set('by-hand');
      }
    }
  }
}
