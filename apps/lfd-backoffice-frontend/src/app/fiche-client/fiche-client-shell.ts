import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldPanelHostService,
  FoldSurfaceDirective,
  FoldViewNavComponent,
} from 'fold-ng';
import { filter, map } from 'rxjs';

import { PermissionsStore } from '../auth/permissions.store';
import { PinnedAccountsStore, MAX_PINNED } from '../commercial/cockpit/pinned-store';
import {
  companyStatusLabel,
  companyStatusTone,
} from '../commercial/calendrier/customer-sheet/customer-format';
import { NotifyService } from '../notify.service';
import { WorkspaceCatalogue } from '../shared/workspace-rail/workspaces';
import { provideWorkspaceRail } from '../shared/workspace-rail/workspace-rail.store';
import { AdminCompanyHierarchyService } from '../comptes-clients/admin-company-hierarchy.service';
import { clientMenu, clientPageOf, type ClientPlace } from './client-tabs';
import { ClientSheetStore } from './client-sheet.store';
import { CompanyDetailStore } from '../comptes-clients/company-cache/company-detail.store';
import { watchCompanySubjects } from '../comptes-clients/company-cache/company-subjects';
import { CompteChiffres } from '../shared/compte-chiffres/compte-chiffres';
import { dialogSide } from '../b2b/reglages/delivery-zones-section/delivery-audiences';
import { NoteContactPanel } from './panels/note-contact-panel/note-contact-panel';

/**
 * La **coquille d'un compte client** : un en-tête qui porte le nom de la société
 * et les actions qui valent partout (retour, épingle), le menu des sujets, et la
 * page courante. Le menu et ses pages sont dans `client-tabs.ts`.
 *
 * Le nom de la société est chargé **ici**, une fois : chaque page le réclamerait
 * sinon, et l'en-tête clignoterait à chaque changement.
 */
@Component({
  selector: 'app-fiche-client-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    RouterOutlet,
    CompteChiffres,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    FoldViewNavComponent,
  ],
  // Fourni ICI, et pas à la racine : le magasin naît avec la coquille et meurt
  // avec elle, donc le compte suivant ne s'ouvre jamais sur les chiffres du
  // précédent. Les vues enfants l'injectent — c'est la MÊME instance.
  providers: [ClientSheetStore],
  templateUrl: './fiche-client-shell.html',
  styleUrl: './fiche-client-shell.scss',
})
export class FicheClientShell {
  /** L'identifiant de la société, lié depuis le segment de route. */
  readonly id = input.required<string>();

  private readonly store = inject(ClientSheetStore);
  private readonly router = inject(Router);
  private readonly hierarchy = inject(AdminCompanyHierarchyService);
  private readonly details = inject(CompanyDetailStore);
  private readonly pins = inject(PinnedAccountsStore);
  private readonly notify = inject(NotifyService);
  private readonly panelHost = inject(FoldPanelHostService);

  private readonly permissions = inject(PermissionsStore);

  /** La fiche, lue une fois pour la coquille ET ses vues. */
  protected readonly sheet = this.store.sheet;

  protected readonly statusLabel = computed(() => companyStatusLabel(this.sheet()?.status ?? ''));
  protected readonly statusTone = computed(() => companyStatusTone(this.sheet()?.status ?? ''));

  /** La page ouverte. Le routeur émet plusieurs fois : un vrai flux, donc `toSignal`. */
  private readonly currentPage = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => clientPageOf(event.urlAfterRedirects)),
    ),
    { initialValue: clientPageOf(this.router.url) },
  );

  /** `null` tant que la hiérarchie n'est pas lue ; `unknown` si elle n'a pas pu l'être. */
  private readonly readPlace = signal<ClientPlace | null>(null);

  /** Le menu suit le lecteur (ses droits), le compte (a-t-il des sites ?) et l'adresse. */
  protected readonly menu = computed(() =>
    clientMenu({
      current: this.currentPage(),
      // Avant la lecture, un compte sans principal passe pour seul : l'entrée
      // « Sous-comptes » paraît, elle ne disparaît pas sous le doigt.
      place: this.readPlace() ?? ((this.sheet()?.parent ?? null) === null ? 'alone' : 'site'),
      can: (permission) => this.permissions.can(permission),
    }),
  );

  protected readonly title = computed<string>(() => {
    const name = this.store.displayName();
    return name === '' ? 'Compte client' : name;
  });

  constructor() {
    // 🔴 **Le rail du Commercial reste ouvert.** Il disparaissait en entrant
    // ici : la fiche est une route de premier niveau (`comptes-clients/:id`),
    // hors de `/commercial`, donc quitter la liste détruisait la page qui
    // publiait le rail et personne ne le republiait. Descendre dans un compte
    // n'est pas quitter le poste commercial — c'est y ouvrir un dossier.
    provideWorkspaceRail(inject(WorkspaceCatalogue).rail('commercial'));

    // Un `input` de route n'est **pas encore lié** dans le constructeur : le lire
    // ici lève NG0950, que le `catch` du chargement avalait — l'en-tête restait
    // sur « Compte client » sans que rien ne le signale. L'effet attend la
    // liaison, et rejoue si on passe d'un compte à un autre.
    effect(() => {
      const id = this.id();
      // Entrer dans un dossier le relit : la copie partagée ne sert qu'entre
      // ses onglets, pas d'une visite à l'autre.
      this.details.forget(id);
      this.readPlace.set(null);
      void this.store.load(id);
      void this.loadPlace(id);
    });
    // L'en-tête et le tableau de bord suivent le compte ET ses commandes (le
    // CA, les dernières commandes, les paniers) : un geste fait ailleurs les
    // relit sans démonter la fiche.
    watchCompanySubjects(['companies', 'orders-all'], () => this.store.refresh());
    // Rattacher ou détacher un site change le menu.
    watchCompanySubjects(['companies'], () => this.loadPlace(this.id()));
  }

  /** Lit la place du compte dans le détail que ses pages partagent. */
  private async loadPlace(id: string): Promise<void> {
    let place: ClientPlace = 'unknown';
    try {
      const hierarchy = await this.hierarchy.hierarchyOf(id);
      if (hierarchy !== undefined) {
        place =
          hierarchy.parent !== null
            ? 'site'
            : hierarchy.subAccounts.length > 0
              ? 'principal'
              : 'alone';
      }
    } catch {
      // Place inconnue : l'entrée reste offerte, et sa page dira la panne.
    }
    if (id === this.id()) {
      this.readPlace.set(place);
    }
  }

  /** Noter un contact écrit sur la fiche : le droit d'écrire les comptes. */
  protected readonly canNoteContact = computed(() => this.permissions.can('b2b_companies:write'));

  /**
   * Ouvre « Noter un contact ». Un succès relit la fiche : l'échange entre
   * dans son historique (`company.contacted`).
   */
  protected noteContact(): void {
    const ref = this.panelHost.open(NoteContactPanel, {
      side: dialogSide(),
      data: { companyId: this.id(), companyName: this.title() },
    });
    void ref.closed.then((noted) => {
      if (noted === true) {
        void this.store.reload();
      }
    });
  }

  protected isPinned(): boolean {
    return this.pins.isPinned(this.id());
  }

  /**
   * Épingle ou retire. Un refus (limite atteinte) se **dit** — un clic sans effet
   * ni explication est le meilleur moyen de faire croire à une panne.
   */
  protected togglePin(): void {
    const wasPinned = this.isPinned();
    if (!this.pins.toggle(this.id())) {
      this.notify.error(`Maximum ${MAX_PINNED} comptes épinglés — retirez-en un d'abord.`);
      return;
    }
    this.notify.success(
      wasPinned ? 'Compte retiré du suivi.' : 'Compte épinglé au tableau de bord.',
    );
  }
}
