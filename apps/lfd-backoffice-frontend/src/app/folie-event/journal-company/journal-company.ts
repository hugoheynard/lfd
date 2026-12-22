import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import type {
  FolieEventBusinessLedgerAccountView,
  FolieEventLedgerEntityView,
  FolieEventLedgerExportFileView,
  FolieEventLedgerSettings,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { JournalStore } from '../data/journal.store';
import { LedgerService } from '../data/ledger.service';
import { FiscalExportCard } from '../fiscal-export-card/fiscal-export-card';
import { JournalAccountsCard } from '../journal-accounts-card/journal-accounts-card';
import { JournalFilesCard } from '../journal-files-card/journal-files-card';
import { JournalPendingCard } from '../journal-pending-card/journal-pending-card';
import {
  LedgerSettingsPanel,
  type LedgerSettingsPanelData,
} from '../ledger-settings-panel/ledger-settings-panel';
import {
  OpenAccountPanel,
  type OpenAccountPanelData,
} from '../open-account-panel/open-account-panel';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Le journal d'une société** : ses réglages, ce qui est à exporter, ses
 * fichiers, les comptes de ses clientes, l'export fiscal. Générer est définitif : le fichier
 * est gardé par le serveur même si son téléchargement échoue.
 */
@Component({
  selector: 'app-fe-journal-company',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FiscalExportCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    JournalAccountsCard,
    JournalFilesCard,
    JournalPendingCard,
  ],
  templateUrl: './journal-company.html',
  styleUrl: './journal-company.scss',
})
export class JournalCompany implements OnInit {
  private readonly api = inject(LedgerService);
  private readonly store = inject(JournalStore);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  readonly entity = input.required<FolieEventLedgerEntityView>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly settings = signal<FolieEventLedgerSettings | null>(null);
  protected readonly accounts = signal<readonly FolieEventBusinessLedgerAccountView[]>([]);
  protected readonly generating = this.store.generating.asReadonly();
  protected readonly downloading = signal<string | null>(null);
  protected readonly refusal = signal<string | null>(null);
  /** La page n'a pas pu être relue : elle montre l'état d'avant, et rien ne part de là. */
  protected readonly stale = signal(false);

  protected readonly canWrite = computed(() => this.permissions.can('folie_event_fiscal:write'));
  protected readonly canGenerate = computed(
    () =>
      this.canWrite() &&
      this.settings() !== null &&
      this.entity().ready.length > 0 &&
      !this.generating() &&
      !this.stale(),
  );
  protected readonly settingsSummary = computed(() => {
    const settings = this.settings();
    if (settings === null) {
      return this.canWrite()
        ? 'Sans code de journal ni comptes, aucune pièce ne peut partir.'
        : 'Sans code de journal ni comptes, aucune pièce ne peut partir. Demandez à une personne qui a le droit d’écriture.';
    }
    const { journalCode, personAccount, businessAccount } = settings;
    return `Journal ${journalCode} · particuliers ${personAccount} · sociétés ${businessAccount}`;
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      await this.readSheet();
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
      this.state.set('error');
    }
  }

  /** Génère, relit la page, puis télécharge. Un second clic pendant l'envoi ne fait rien. */
  async generate(): Promise<void> {
    if (!this.canGenerate()) {
      return;
    }
    const { legalEntityId } = this.entity();
    this.store.generating.set(true);
    this.refusal.set(null);
    try {
      const id = await this.api.generate(legalEntityId, this.intents.keyFor(legalEntityId));
      this.intents.done(legalEntityId);
      await this.refresh();
      const file = this.store
        .entities()
        .find((entity) => entity.legalEntityId === legalEntityId)
        ?.exports.find((candidate) => candidate.id === id);
      if (file !== undefined && (await this.download(file))) {
        this.notify.success(`Fichier ${file.reference} généré et téléchargé.`);
      }
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'Le fichier n’a pas pu être généré : réessayez.'));
    } finally {
      this.store.generating.set(false);
    }
  }

  /** `true` si le fichier est enregistré. Un échec dit où le retrouver. */
  async download(file: FolieEventLedgerExportFileView): Promise<boolean> {
    if (this.downloading() !== null) {
      return false;
    }
    this.downloading.set(file.id);
    this.refusal.set(null);
    try {
      saveBlob(await this.api.file(file.id), file.fileName);
      return true;
    } catch (error) {
      this.refusal.set(
        `Le fichier ${file.reference} n’a pas pu être téléchargé : ${await blobRefusalMessage(error)} Il reste dans « Fichiers générés ».`,
      );
      return false;
    } finally {
      this.downloading.set(null);
    }
  }

  async openSettings(): Promise<void> {
    const { legalEntityId, name } = this.entity();
    const { closed } = this.panels.open<LedgerSettingsPanelData, true>(LedgerSettingsPanel, {
      data: {
        legalEntityId,
        companyName: name,
        settings: this.settings(),
        canWrite: this.canWrite(),
      },
    });
    if ((await closed) === true) {
      await this.refresh();
    }
  }

  async openAccount(account: FolieEventBusinessLedgerAccountView): Promise<void> {
    const { closed } = this.panels.open<OpenAccountPanelData, true>(OpenAccountPanel, {
      data: { legalEntityId: this.entity().legalEntityId, account },
    });
    if ((await closed) === true) {
      await this.refresh();
    }
  }

  /** Après un refus, relire dit ce qu'il en est : une autre personne a pu générer entre-temps. */
  async readAgain(): Promise<void> {
    this.refusal.set(null);
    await this.refresh();
  }

  /** Relit tout sans vider l'écran ; un échec se dit, le geste d'avant reste acquis. */
  private async refresh(): Promise<void> {
    try {
      await Promise.all([this.store.reload(), this.readSheet()]);
      this.stale.set(false);
    } catch {
      this.stale.set(true);
    }
  }

  private async readSheet(): Promise<void> {
    const { legalEntityId } = this.entity();
    const [settings, accounts] = await Promise.all([
      this.api.settings(legalEntityId),
      this.api.businessAccounts(legalEntityId),
    ]);
    this.settings.set(settings);
    this.accounts.set(accounts);
  }
}
