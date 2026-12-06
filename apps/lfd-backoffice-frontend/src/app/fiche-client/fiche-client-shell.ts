import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldPanelHostService,
  FoldSurfaceDirective,
  FoldViewNavComponent,
  type FoldViewNavItem,
} from 'fold-ng';

import type { StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../auth/permissions.store';
import { PinnedAccountsStore, MAX_PINNED } from '../commercial/cockpit/pinned-store';
import {
  companyStatusLabel,
  companyStatusTone,
} from '../commercial/calendrier/customer-sheet/customer-format';
import { NotifyService } from '../notify.service';
import { WorkspaceCatalogue } from '../shared/workspace-rail/workspaces';
import { provideWorkspaceRail } from '../shared/workspace-rail/workspace-rail.store';
import { ClientSheetStore } from './client-sheet.store';
import { CompanyDetailStore } from '../comptes-clients/company-cache/company-detail.store';
import { watchCompanySubjects } from '../comptes-clients/company-cache/company-subjects';
import { CompteChiffres } from '../shared/compte-chiffres/compte-chiffres';
import { dialogSide } from '../b2b/reglages/delivery-zones-section/delivery-audiences';
import { NoteContactPanel } from './panels/note-contact-panel/note-contact-panel';

/**
 * La **coquille d'un compte client** : un en-tête qui porte le nom de la société
 * et les actions qui valent partout (retour, épingle), un rail de vues, et la
 * vue courante.
 *
 * Cinq vues, parce qu'un compte se regarde de cinq façons qui n'ont pas les
 * mêmes lecteurs :
 *
 * - **Tableau de bord** — ce que le commercial regarde avant d'appeler : les
 *   chiffres, les dernières commandes, l'historique d'interaction. C'est la
 *   fiche qu'on avait construite dans la page rendez-vous ;
 * - **Informations** — l'état civil du compte : pièces d'activation, identité,
 *   contacts, adresses. Ce qu'on ouvre pour *corriger* quelque chose ;
 * - **Notes** — les photos des notes papier du commercial, qu'il classe à la
 *   main. Derrière `b2b_client_notes:read` : ni la comptabilité ni le support ;
 * - **Commandes** — ce qu'il a acheté, et à quel rythme ;
 * - **Facturation** — ce qui reste à facturer (au compte, par mois) face à ce
 *   qui est déjà réglé à la commande. Un **relevé**, pas des factures : la
 *   plateforme n'en émet aucune ;
 * - **Stats** — ce que le compte pèse, à quel rythme, et sur quoi. L'onglet
 *   Commandes montre des lignes, celui-ci une forme : la même matière, lue de
 *   loin ;
 * - **Paniers récurrents** — ce qui va tomber sans que personne ne recommande.
 *   Une vue à part et non un bloc de l'onglet Commandes : une commande passée est
 *   un fait, un panier récurrent est un engagement qui produira des faits ;
 *   les mélanger, c'était compter les seconds pour rien ;
 * - **Alertes** — ce que la plateforme surveille chez lui, et ce que ce compte
 *   fait de chaque règle (la suivre, l'éteindre, ou porter la sienne) ;
 * - **Données** — ce que le système sait de lui, journal compris.
 *
 * Le nom de la société est chargé **ici**, une fois : chaque vue le réclamerait
 * sinon, et l'en-tête clignoterait à chaque changement d'onglet.
 */
/** Un onglet, et le droit qui l'ouvre. `null` = celui de la fiche suffit. */
interface GuardedTab extends FoldViewNavItem {
  readonly permission: StaffPermission | null;
}

const ALL_TABS: readonly GuardedTab[] = [
  {
    key: 'dashboard',
    label: 'Tableau de bord',
    link: 'dashboard',
    icon: 'dashboard',
    permission: null,
  },
  {
    key: 'informations',
    label: 'Informations',
    link: 'informations',
    icon: 'company',
    permission: null,
  },
  // Juste après Informations : la hiérarchie des comptes a son onglet, visible
  // pour tout client — un client seul y trouve « Créer » et « Rattacher ».
  {
    key: 'sous-comptes',
    label: 'Sous-comptes',
    link: 'sous-comptes',
    icon: 'org-chart',
    permission: null,
  },
  // Entre Informations et Commandes, et derrière son propre droit : la
  // comptabilité et le support lisent la fiche, pas les notes de la commerciale.
  {
    key: 'notes',
    label: 'Notes',
    link: 'notes',
    icon: 'edit',
    permission: 'b2b_client_notes:read',
  },
  {
    key: 'commandes',
    label: 'Commandes',
    link: 'commandes',
    icon: 'shopping-cart',
    permission: 'b2b_orders:read',
  },
  // Juste après les commandes : ce qu'il paie se lit à côté de ce qu'il achète.
  { key: 'tarifs', label: 'Tarifs', link: 'tarifs', icon: 'tag', permission: 'b2b_pricing:read' },
  // Juste après les tarifs : ce qu'il est seul à pouvoir commander (plan des
  // articles sur mesure, L1a). Derrière le droit du sur mesure (2026-10-30),
  // que la fiche (`b2b_companies:read`) ne garantit pas.
  {
    key: 'articles-reserves',
    label: 'Articles réservés',
    link: 'articles-reserves',
    icon: 'lock',
    permission: 'lfc_made_to_order:read',
  },
  // Juste après les articles réservés : ce que le principal lui laisse
  // commander. Seulement sur un sous-compte (filtré dans `tabs`).
  {
    key: 'carte',
    label: 'Carte',
    link: 'carte',
    icon: 'list',
    permission: 'lfc_catalog:read',
  },
  // La carte commune de ses sites : seulement sur un principal (filtré dans `tabs`).
  {
    key: 'carte-des-sites',
    label: 'Carte des sites',
    link: 'carte-des-sites',
    icon: 'list',
    permission: 'lfc_catalog:read',
  },
  {
    key: 'paniers-recurrents',
    label: 'Paniers récurrents',
    link: 'paniers-recurrents',
    icon: 'repeat',
    permission: null,
  },
  {
    key: 'facturation',
    label: 'Facturation',
    link: 'facturation',
    icon: 'receipt',
    permission: null,
  },
  { key: 'alertes', label: 'Alertes', link: 'alertes', icon: 'bell', permission: null },
  { key: 'stats', label: 'Stats', link: 'stats', icon: 'stats', permission: null },
  // `timeline` et non `stats` : cet onglet montre l'identité technique et le
  // JOURNAL du compte. Il portait le même glyphe que « Stats » juste à côté,
  // et deux onglets voisins au même dessin ne se distinguent que par le mot.
  { key: 'data', label: 'Données', link: 'data', icon: 'timeline', permission: null },
];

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
  private readonly details = inject(CompanyDetailStore);
  private readonly pins = inject(PinnedAccountsStore);
  private readonly notify = inject(NotifyService);
  private readonly panelHost = inject(FoldPanelHostService);

  /**
   * Barre repliée en accordéon d'icônes sur un écran étroit : chaque onglet
   * tombe à son icône, sauf l'actif qui garde son libellé.
   *
   * Une barre horizontale qui déborde devient défilante — donc des onglets
   * qu'on ne voit qu'en balayant, sans savoir qu'ils sont là. Repliée, ils
   * tiennent tous à l'écran, et le seul libellé qui compte vraiment — celui de
   * la page où l'on est — reste lisible.
   */

  private readonly permissions = inject(PermissionsStore);

  /** La fiche, lue une fois pour la coquille ET ses vues. */
  protected readonly sheet = this.store.sheet;

  protected readonly statusLabel = computed(() => companyStatusLabel(this.sheet()?.status ?? ''));
  protected readonly statusTone = computed(() => companyStatusTone(this.sheet()?.status ?? ''));

  /**
   * 🔴 **Un `computed`, parce qu'un onglet dépend d'un droit.**
   *
   * « Tarifs » lit les prix négociés du compte, derrière `b2b_pricing:read` —
   * que la fiche, ouverte à `b2b_companies:read`, ne garantit pas. « Notes »
   * de même, derrière `b2b_client_notes:read`. Le garde de
   * route referme l'URL tapée ; ce filtre évite de proposer une destination qui
   * redirigerait ailleurs sans rien dire.
   *
   * Le front CACHE, le serveur REFUSE : la surface `b2b_pricing` du backend est
   * le vrai mur.
   */
  protected readonly tabs = computed<FoldViewNavItem[]>(() =>
    ALL_TABS.filter(
      (tab) =>
        (tab.permission === null || this.permissions.can(tab.permission)) &&
        // Un compte sans principal n'a pas de carte (`carte-des-sites.md`, § 3.1).
        (tab.key !== 'carte' || (this.sheet()?.parent ?? null) !== null) &&
        // La carte commune n'existe que sur un principal (§ 6.1).
        (tab.key !== 'carte-des-sites' || (this.sheet()?.parent ?? null) === null),
    ),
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
      void this.store.load(id);
    });
    // L'en-tête et le tableau de bord suivent le compte ET ses commandes (le
    // CA, les dernières commandes, les paniers) : un geste fait ailleurs les
    // relit sans démonter la fiche.
    watchCompanySubjects(['companies', 'orders-all'], () => this.store.refresh());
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
