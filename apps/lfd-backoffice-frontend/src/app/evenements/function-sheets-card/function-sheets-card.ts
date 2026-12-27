import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { EVENT_FUNCTION_SHEET_MAX_BYTES, type FunctionSheetView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFileDropzoneComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { eventDayLabel, sheetRefusal, sizeLabel, stampLabel } from '../event-format';
import { EventsService } from '../events.service';

const COLUMNS: readonly FoldTableColumn<FunctionSheetView>[] = [
  { key: 'fileName', label: 'Fiche', value: (row) => row.fileName },
  { key: 'day', label: 'Jour', value: (row) => eventDayLabel(row.day) },
  { key: 'uploadedAt', label: 'Déposée le', value: (row) => stampLabel(row.uploadedAt) },
  { key: 'size', label: 'Taille', numeric: true, value: (row) => sizeLabel(row.sizeBytes) },
  { key: 'actions', label: 'Actions' },
];

/**
 * **Les fiches de fonction d'un événement**
 * (`documentation/evenements/les-evenements.md`, § 4) — les télécharger, en
 * déposer une en PDF, en retirer une après confirmation. L'écran refuse avant
 * l'envoi un fichier qui n'est pas un PDF ou qui dépasse la borne ; pour le
 * reste, c'est le refus du serveur qui s'affiche. Sur plusieurs jours, chaque
 * fiche dit le dossier du jour où elle s'imprime.
 */
@Component({
  selector: 'app-function-sheets-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFileDropzoneComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
  ],
  templateUrl: './function-sheets-card.html',
  styleUrl: './function-sheets-card.scss',
})
export class FunctionSheetsCard {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);
  /** Une clé par dépôt, renvoyée jusqu'au succès : un double envoi ne dépose pas deux fiches. */
  private readonly intents = new GestureIntents();

  readonly eventId = input.required<string>();
  readonly sheets = input.required<readonly FunctionSheetView[]>();
  /** Les jours de l'événement, `AAAA-MM-JJ`. */
  readonly days = input.required<readonly string[]>();
  readonly canWrite = input(false);
  /** Une fiche a été déposée ou retirée : le parent relit l'événement. */
  readonly changed = output();

  protected readonly severalDays = computed(() => this.days().length > 1);
  /** Sur un seul jour, la colonne ne dirait que ce que la page dit déjà. */
  protected readonly columns = computed(() =>
    this.severalDays() ? COLUMNS : COLUMNS.filter((column) => column.key !== 'day'),
  );
  protected readonly dayOptions = computed(() =>
    this.days().map((value) => ({ value, label: eventDayLabel(value) })),
  );
  /** Le jour du prochain dépôt : gardé tant qu'il est encore de l'événement. */
  readonly depositDay = linkedSignal<readonly string[], string | null>({
    source: this.days,
    computation: (days, previous) =>
      previous?.value != null && days.includes(previous.value) ? previous.value : (days[0] ?? null),
  });
  protected readonly dayLabel = eventDayLabel;
  protected readonly rowKey = (row: FunctionSheetView): string => row.id;
  protected readonly hint = `Un PDF de ${sizeLabel(EVENT_FUNCTION_SHEET_MAX_BYTES)} au plus — depuis Excel : « Exporter en PDF ».`;

  protected readonly depositing = signal(false);
  /** La fiche que le prochain dépôt remplace, ou `null` pour un dépôt neuf. */
  readonly replacing = signal<FunctionSheetView | null>(null);
  /** La fiche en cours de retrait ou de téléchargement. */
  protected readonly pending = signal<string | null>(null);

  async picked(files: readonly File[]): Promise<void> {
    const [file] = files;
    if (file === undefined || this.depositing()) {
      return;
    }
    const refusal = sheetRefusal(file);
    if (refusal !== null) {
      this.notify.refused(null, refusal);
      return;
    }
    const replaced = this.replacing();
    const day = this.severalDays() ? this.depositDay() : null;
    const subject = `${replaced === null ? `deposit:${day ?? ''}` : `replace:${replaced.id}`}:${this.eventId()}:${file.name}:${file.size}`;
    this.depositing.set(true);
    try {
      const key = this.intents.keyFor(subject);
      if (replaced === null) {
        await this.api.depositSheet(this.eventId(), file, day, key);
      } else {
        await this.api.replaceSheet(this.eventId(), replaced.id, file, key);
      }
      this.intents.done(subject);
      this.replacing.set(null);
      this.notify.success(
        replaced === null ? 'Fiche déposée.' : 'Fiche remplacée par la nouvelle version.',
      );
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'La fiche n’a pas pu être déposée.');
    } finally {
      this.depositing.set(false);
    }
  }

  protected async download(sheet: FunctionSheetView): Promise<void> {
    this.pending.set(sheet.id);
    try {
      saveBlob(await this.api.sheetFile(this.eventId(), sheet.id), sheet.fileName);
    } catch (error) {
      this.notify.refused(null, await blobRefusalMessage(error));
    } finally {
      this.pending.set(null);
    }
  }

  async moveTo(sheet: FunctionSheetView, day: string): Promise<void> {
    if (day === sheet.day) {
      return;
    }
    this.pending.set(sheet.id);
    try {
      await this.api.setSheetDay(this.eventId(), sheet.id, day);
      this.notify.success('Jour de la fiche changé.');
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'Le jour de la fiche n’a pas pu être changé.');
    } finally {
      this.pending.set(null);
    }
  }

  async archive(sheet: FunctionSheetView): Promise<void> {
    this.pending.set(sheet.id);
    try {
      await this.api.archiveSheet(this.eventId(), sheet.id);
      this.notify.success('Fiche retirée.');
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'La fiche n’a pas pu être retirée.');
    } finally {
      this.pending.set(null);
    }
  }
}
