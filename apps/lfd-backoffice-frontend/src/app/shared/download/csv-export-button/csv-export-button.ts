import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FoldButtonComponent } from 'fold-ng';

import { NotifyService } from '../../../notify.service';
import { saveBlob } from '../save-blob';

/**
 * **« Exporter le CSV »** d'une liste. Un téléchargement raté ne laisse aucune
 * trace à l'écran : son échec se dit, sinon on reclique en croyant le bouton
 * mort.
 */
@Component({
  selector: 'app-csv-export-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent],
  template: `
    <button
      foldButton
      type="button"
      emphasis="outline"
      intent="neutral"
      icon="download"
      [loading]="busy()"
      (click)="download()"
    >
      Exporter le CSV
    </button>
  `,
})
export class CsvExportButton {
  /** La lecture du fichier, par `HttpClient` : elle porte le jeton staff. */
  readonly load = input.required<() => Promise<Blob>>();
  readonly fileName = input.required<string>();

  private readonly notify = inject(NotifyService);
  protected readonly busy = signal(false);

  protected async download(): Promise<void> {
    this.busy.set(true);
    try {
      saveBlob(await this.load()(), this.fileName());
    } catch (error) {
      this.notify.error(error, 'Export impossible.');
    } finally {
      this.busy.set(false);
    }
  }
}
