import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { V1ConversionStateView, V1PieceLevel, V1PieceReport } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldBadgeVariant,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { instant } from '../invoice-dossier-format';
import { V1ConversionService } from '../v1-conversion.service';
import { V1ConversionJournal } from './v1-conversion-journal/v1-conversion-journal';

const LEVELS: readonly V1PieceLevel[] = ['sha', 'contenu', 'sans_document', 'non_prouvee'];

const LEVEL_LABELS: Readonly<Record<V1PieceLevel, string>> = {
  sha: 'Prouvée à l’octet',
  contenu: 'Prouvée par le contenu',
  sans_document: 'Sans document',
  non_prouvee: 'Non prouvée',
};

const LEVEL_VARIANTS: Readonly<Record<V1PieceLevel, FoldBadgeVariant>> = {
  sha: 'success',
  contenu: 'success',
  sans_document: 'neutral',
  non_prouvee: 'alert',
};

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Numéro' },
  { key: 'level', label: 'Niveau de preuve' },
  { key: 'difference', label: 'Première différence' },
  { key: 'logo', label: '' },
];

const OPEN_SUBJECT = 'v1-conversion-window';
const CONVERT_SUBJECT = 'v1-conversion-apply';

/** Le geste en vol : un seul à la fois, et l'écran le dit sur son bouton. */
type Pending = 'open' | 'dry-run' | 'convert' | null;

/**
 * **Comptabilité › Conversion des factures** (plan
 * `documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 6) — l'état de la conversion des pièces v1, l'essai à sec et son rapport,
 * l'interrupteur, la conversion elle-même et son journal.
 *
 * « Convertir » ne s'active que si la conversion est ouverte, le calendrier
 * la permet et le dernier essai est propre sur autant de pièces qu'il en
 * reste : le serveur refuse de toute façon, l'écran évite le clic inutile.
 */
@Component({
  selector: 'app-conversion-des-factures-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    V1ConversionJournal,
  ],
  templateUrl: './conversion-des-factures-page.html',
  styleUrl: './conversion-des-factures-page.scss',
})
export class ConversionDesFacturesPage {
  private readonly api = inject(V1ConversionService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly columns = COLUMNS;
  protected readonly state = signal<V1ConversionStateView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly pending = signal<Pending>(null);
  protected readonly confirmOpen = signal(false);
  protected readonly confirmConvert = signal(false);
  /** Monte à chaque conversion réussie : le journal se relit. */
  protected readonly journalRevision = signal(0);

  protected readonly canWrite = computed(() =>
    this.permissions.can('invoicing_v1_conversion:write'),
  );

  protected readonly calendarLabel = computed(() => {
    const calendar = this.state()?.calendar;
    if (calendar === undefined) return '';
    switch (calendar.status) {
      case 'open':
        return 'Hors des heures d’émission : permis';
      case 'forbidden':
        return `Interdit jusqu’au ${instant(calendar.until)}`;
      case 'unreachable':
        return 'Le commerce ne répond pas : la conversion est refusée';
    }
  });

  protected readonly canConvert = computed(() => {
    const state = this.state();
    if (state === null || state.remainingPieces === 0) return false;
    const dryRun = state.lastDryRun;
    return (
      state.openUntil !== null &&
      state.calendar.status === 'open' &&
      dryRun !== null &&
      dryRun.clean &&
      dryRun.pieces === state.remainingPieces
    );
  });

  protected readonly convertMessage = computed(() => {
    const pieces = this.state()?.remainingPieces ?? 0;
    const counted = pieces === 1 ? '1 pièce sera convertie' : `${pieces} pièces seront converties`;
    return `${counted}. Irréversible : le corps v1 n’est pas gardé, le PDF archivé l’est.`;
  });

  /** Le total de chaque niveau du dernier essai, dans l'ordre de la preuve. */
  protected readonly levelTotals = computed(() => {
    const report = this.state()?.lastDryRun?.report ?? [];
    return LEVELS.map((level) => ({
      level,
      label: LEVEL_LABELS[level],
      count: report.filter((piece) => piece.level === level).length,
    }));
  });

  protected readonly rowKey = (row: V1PieceReport): string => row.invoiceId;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.state.set(await this.api.state());
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'L’état de la conversion est illisible.'));
    }
  }

  protected async open(): Promise<void> {
    await this.run('open', async () => {
      await this.api.open(this.intents.keyFor(OPEN_SUBJECT));
      this.intents.done(OPEN_SUBJECT);
      this.notify.success('Conversion ouverte pour deux heures.');
    });
    this.confirmOpen.set(false);
  }

  protected async dryRun(): Promise<void> {
    await this.run('dry-run', async () => {
      await this.api.dryRun();
      this.notify.success('Essai à sec terminé.');
    });
  }

  protected async convert(): Promise<void> {
    await this.run('convert', async () => {
      await this.api.convert(this.intents.keyFor(CONVERT_SUBJECT));
      this.intents.done(CONVERT_SUBJECT);
      this.journalRevision.update((revision) => revision + 1);
      this.notify.success('Factures converties.');
    });
    this.confirmConvert.set(false);
  }

  protected async downloadLogo(piece: V1PieceReport): Promise<void> {
    try {
      const logo = await this.api.logo(piece.invoiceId);
      const extension = logo.type === 'image/png' ? 'png' : 'jpg';
      saveBlob(logo, `logo-d-origine-${piece.number}.${extension}`);
    } catch (caught) {
      this.actionError.set(
        httpErrorMessage(caught, `Le logo d’origine de ${piece.number} n’a pas été ressorti.`),
      );
    }
  }

  protected levelLabel(piece: V1PieceReport): string {
    return LEVEL_LABELS[piece.level];
  }

  protected levelVariant(piece: V1PieceReport): FoldBadgeVariant {
    return LEVEL_VARIANTS[piece.level];
  }

  protected instantOf(iso: string): string {
    return instant(iso);
  }

  protected seconds(durationMs: number): string {
    return `${(durationMs / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`;
  }

  /** Un geste, puis l'état relu ; un refus garde son message à l'écran. */
  private async run(gesture: Exclude<Pending, null>, send: () => Promise<void>): Promise<void> {
    this.pending.set(gesture);
    this.actionError.set(null);
    try {
      await send();
    } catch (caught) {
      this.actionError.set(httpErrorMessage(caught, 'Le geste a été refusé.'));
    } finally {
      this.pending.set(null);
    }
    await this.load();
  }
}
