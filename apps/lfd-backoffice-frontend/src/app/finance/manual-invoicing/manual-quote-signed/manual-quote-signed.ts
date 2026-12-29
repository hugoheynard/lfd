import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ManualQuoteDetailView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldFileDropzoneComponent,
} from 'fold-ng';

import { NotifyService } from '../../../notify.service';
import { blobRefusalMessage } from '../../../shared/download/blob-refusal';
import { saveBlob } from '../../../shared/download/save-blob';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisDateTime } from '../manual-invoice-format';
import { ManualQuotesService } from '../manual-quotes.service';

/**
 * **L'exemplaire signé par le client** : le joindre, le relire, le remplacer
 * (demandé par Hugo le 2026-12-29). Facultatif : un accord donné autrement se
 * facture aussi. Le format et la taille se jugent au serveur, sur les octets.
 */
@Component({
  selector: 'app-manual-quote-signed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldFileDropzoneComponent,
  ],
  templateUrl: './manual-quote-signed.html',
  styleUrl: './manual-quote-signed.scss',
})
export class ManualQuoteSigned {
  private readonly api = inject(ManualQuotesService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  readonly quote =
    input.required<Pick<ManualQuoteDetailView, 'id' | 'number' | 'state' | 'signed'>>();
  readonly canWrite = input(false, { transform: booleanAttribute });
  /** Un exemplaire vient d'être joint : relire le devis. */
  readonly changed = output();

  /** Un exemplaire est joint, et on en dépose un autre. */
  protected readonly replacing = signal(false);
  protected readonly depositing = signal(false);
  protected readonly reading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dateTime = parisDateTime;

  protected async picked(files: readonly File[]): Promise<void> {
    const [file] = files;
    if (file === undefined || this.depositing()) {
      return;
    }
    const { id } = this.quote();
    const subject = `signed:${id}:${file.name}:${String(file.size)}:${String(file.lastModified)}`;
    this.depositing.set(true);
    this.error.set(null);
    try {
      await this.api.attachSigned(id, file, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.replacing.set(false);
      this.notify.success('Devis signé joint.');
      this.changed.emit();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "Le devis signé n'a pas pu être joint."));
    } finally {
      this.depositing.set(false);
    }
  }

  protected async download(fileName: string): Promise<void> {
    this.reading.set(true);
    this.error.set(null);
    try {
      saveBlob(await this.api.signed(this.quote().id), fileName);
    } catch (caught) {
      this.error.set(await blobRefusalMessage(caught));
    } finally {
      this.reading.set(false);
    }
  }
}
