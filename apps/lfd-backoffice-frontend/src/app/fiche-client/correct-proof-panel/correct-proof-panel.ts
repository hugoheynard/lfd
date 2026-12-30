import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import {
  instantToLocal,
  MANDATE_CORRECTION_REASON_MIN_LENGTH,
  type PaymentMandateView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldFileDropzoneComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { MandatesService } from '../mandat/mandates.service';

/** Ce que la fiche remet au panneau : le mandat, et de quoi reconnaître son papier. */
export interface CorrectProofPanelData {
  readonly companyId: string;
  readonly companyName: string;
  readonly siren: string;
  readonly accountLast4: string;
  /** La vue AFFICHÉE : sa révision dit quelle pièce on remplace. */
  readonly mandate: PaymentMandateView;
}

/**
 * **Remplacer le scan d'un mandat actif**, activé sur le mauvais papier.
 *
 * Le fichier s'affiche avant l'envoi, sous la référence et le nom attendus :
 * c'est cette relecture qui manque quand un mandat s'active sur le scan d'une
 * autre société.
 *
 * Un refus reste dans le panneau, saisie comprise : la date que la banque
 * connaît déjà se corrige ici, sans tout refaire.
 */
@Component({
  selector: 'app-correct-proof-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldFileDropzoneComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './correct-proof-panel.html',
  styleUrl: './correct-proof-panel.scss',
})
export class CorrectProofPanel implements FoldPanelContent<CorrectProofPanelData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'xl' };

  readonly data = input<CorrectProofPanelData | undefined>();

  protected readonly panel = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly mandates = inject(MandatesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly intents = new GestureIntents();

  protected readonly file = signal<File | null>(null);
  protected readonly preview = signal<SafeResourceUrl | null>(null);
  protected readonly signedAt = signal('');
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private objectUrl: string | null = null;

  /** Une photo se rend en `<img>`, un PDF en `<iframe>`. */
  protected readonly isImage = computed(() => this.file()?.type.startsWith('image/') ?? false);

  /** Le jour de signature enregistré, `26/11/2026`. */
  protected readonly currentDay = computed(() => {
    const acceptedAt = this.data()?.mandate.acceptedAt ?? null;
    return acceptedAt === null
      ? '—'
      : instantToLocal(new Date(acceptedAt)).day.split('-').reverse().join('/');
  });

  protected readonly ready = computed(
    () =>
      this.file() !== null &&
      this.signedAt() !== '' &&
      this.reason().trim().length >= MANDATE_CORRECTION_REASON_MIN_LENGTH &&
      !this.saving(),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.releasePreview();
    });
  }

  protected pick(files: readonly File[]): void {
    const [file] = files;
    if (file === undefined) {
      return;
    }
    this.releasePreview();
    this.error.set(null);
    this.file.set(file);
    this.objectUrl = URL.createObjectURL(file);
    // Une URL d'objet que le navigateur vient de fabriquer pour ce fichier local.
    this.preview.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
  }

  protected async submit(): Promise<void> {
    const opened = this.data();
    const file = this.file();
    if (opened === undefined || file === null || !this.ready()) {
      return;
    }
    const payload = {
      signedAt: this.signedAt(),
      reason: this.reason().trim(),
      proofRevision: opened.mandate.proofRevision,
    };
    // Une saisie changée après un refus est une autre intention.
    const subject = JSON.stringify([file.name, file.size, file.lastModified, payload]);
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.mandates.correctProof(
        opened.companyId,
        opened.mandate.id,
        file,
        payload,
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.panel.close(true);
    } catch (error) {
      this.error.set(httpErrorMessage(error, 'Le scan n’a pas pu être remplacé.'));
    } finally {
      this.saving.set(false);
    }
  }

  private releasePreview(): void {
    if (this.objectUrl !== null) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.preview.set(null);
  }
}
