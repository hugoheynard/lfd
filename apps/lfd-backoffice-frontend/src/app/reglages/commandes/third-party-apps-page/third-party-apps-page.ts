import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { ThirdPartyAppView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { GestureIntents } from '../../../shared/gesture-intents';
import { ThirdPartyAppsService } from '../third-party-apps.service';

type LoadState = 'loading' | 'ready' | 'error';

/** Le sujet de l'intention d'ajouter : une création à la fois. */
const CREATE_INTENT = 'create';

/**
 * **Réglages › Commandes › Applications tierces**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2) — la liste que la saisie du
 * comptoir propose quand une application a encaissé à notre place. Une liste
 * plutôt qu'un nom libre : le rapport « hors système » regroupe alors sans
 * fautes de frappe.
 *
 * Une application ne s'efface pas : elle s'archive (elle n'est plus proposée,
 * les commandes passées gardent son nom) et se désarchive. Le serveur refuse
 * deux noms égaux sans casse ni espaces, archivées comprises : le refus
 * s'affiche avec sa phrase. Écrire demande `lfc_order_settings:write`.
 */
@Component({
  selector: 'app-third-party-apps-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './third-party-apps-page.html',
  styleUrl: './third-party-apps-page.scss',
})
export class ThirdPartyAppsPage {
  private readonly api = inject(ThirdPartyAppsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly apps = signal<readonly ThirdPartyAppView[]>([]);
  protected readonly active = computed(() => this.apps().filter((app) => app.archivedAt === null));
  protected readonly archived = computed(() =>
    this.apps().filter((app) => app.archivedAt !== null),
  );

  protected readonly newName = signal('');
  /** L'application en cours de renommage, et le nom tapé. */
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameValue = signal('');
  /** L'application dont un geste est en vol (ou `create`). */
  protected readonly busyId = signal<string | null>(null);
  /** Le dernier refus, en clair. */
  protected readonly refusal = signal<string | null>(null);

  protected readonly canCreate = computed(
    () => this.newName().trim() !== '' && this.busyId() === null,
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.apps.set(await this.api.list(true));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async create(): Promise<void> {
    if (!this.canCreate()) {
      return;
    }
    const done = await this.run(CREATE_INTENT, (key) =>
      this.api.create(this.newName().trim(), key),
    );
    if (done) {
      this.newName.set('');
    }
  }

  protected startRename(app: ThirdPartyAppView): void {
    this.renamingId.set(app.id);
    this.renameValue.set(app.name);
    this.refusal.set(null);
  }

  protected cancelRename(): void {
    this.renamingId.set(null);
  }

  async rename(app: ThirdPartyAppView): Promise<void> {
    const name = this.renameValue().trim();
    if (name === '' || name === app.name) {
      this.renamingId.set(null);
      return;
    }
    const done = await this.run(
      `rename:${app.id}`,
      (key) => this.api.rename(app.id, name, key),
      app.id,
    );
    if (done) {
      this.renamingId.set(null);
    }
  }

  async archive(app: ThirdPartyAppView): Promise<void> {
    await this.run(`archive:${app.id}`, (key) => this.api.archive(app.id, key), app.id);
  }

  async unarchive(app: ThirdPartyAppView): Promise<void> {
    await this.run(`unarchive:${app.id}`, (key) => this.api.unarchive(app.id, key), app.id);
  }

  /** Un geste sous sa clé d'intention, puis la liste relue. Un refus garde la saisie. */
  private async run(
    subject: string,
    send: (intentKey: string) => Promise<unknown>,
    busy: string = subject,
  ): Promise<boolean> {
    this.busyId.set(busy);
    this.refusal.set(null);
    try {
      await send(this.intents.keyFor(subject));
      this.intents.done(subject);
    } catch (error: unknown) {
      this.refusal.set(httpErrorMessage(error, 'Le geste n’a pas abouti. Réessayez.'));
      this.busyId.set(null);
      return false;
    }
    try {
      this.apps.set(await this.api.list(true));
    } catch {
      this.refusal.set('Enregistré, mais la liste n’a pas pu être relue. Rechargez la page.');
    } finally {
      this.busyId.set(null);
    }
    return true;
  }
}
