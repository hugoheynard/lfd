import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FoldAsideLayoutComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldDisclosureComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNavLayoutComponent,
  FoldPageSectionComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';
import {
  CompanyActivationChecklist,
  CompanyAddressesCard,
  CompanyContactsCard,
  CompanyFulfillmentCard,
  CompanyIdentityCard,
  CompanyIdentityFields,
  CompanyReferenceCard,
  COMPANY_NATURE_OPTIONS,
  EMPTY_COMPANY_IDENTITY_DRAFT,
  natureOfLegalForm,
  type CompanyNature,
  type CompanyActivationStep,
  type CompanyIdentityDraft,
} from '@lfd/b2b-ui/company';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { CompanyDetailStore } from '../../comptes-clients/company-cache/company-detail.store';
import { PermissionsStore } from '../../auth/permissions.store';
import { AccountDeletionZone } from '../account-deletion-zone/account-deletion-zone';
import { AccountTerminationZone } from '../account-termination-zone/account-termination-zone';
import { DeletedAccountBanner } from '../deleted-account-banner/deleted-account-banner';
import { ActivationAside } from '../activation-aside/activation-aside';
import { HolderPicker, type HolderChoice } from '../holder-picker/holder-picker';
import {
  PaymentRemovalsZone,
  type PaymentRemovalKey,
} from '../payment-removals-zone/payment-removals-zone';
import { PaiementSection } from '../paiement-section/paiement-section';
import { PayerBillingModeCard } from '../payer-billing-mode-card/payer-billing-mode-card';
import { BillingModeChoice } from '../billing-mode-choice/billing-mode-choice';
import {
  initialBillingModeMissing,
  type InitialBillingMode,
} from '../facturation/initial-billing-mode';
import { FollowParentToggle } from '../follow-parent-toggle/follow-parent-toggle';
import { FicheClientActions } from './fiche-client.actions';
import { FicheClientFacade } from './fiche-client.facade';
import { FicheClientPanels } from './fiche-client.panels';
import { FicheClientStore } from './fiche-client.store';
import {
  informationTabs,
  injectInformationTab,
  tabOfStep,
  type InformationTab,
} from './information-tabs';
import { followsBilling, openingSteps } from './activation-steps';
import type { AdminCompanyDetail } from '../../comptes-clients/admin-company';
import { SiteIdentityCard } from '../site-identity-card/site-identity-card';
import { SiteNameCard } from '../site-name-card/site-name-card';
import { ChorusRoutingCard } from '../chorus-routing-card/chorus-routing-card';
import { ChorusServiceCard } from '../chorus-service-card/chorus-service-card';
import { ExternalOrderNumberCard } from '../external-order-number-card/external-order-number-card';
import { SeparateInvoiceChoiceCard } from '../separate-invoice-choice-card/separate-invoice-choice-card';
import { SitePaymentNote } from '../site-payment-note/site-payment-note';
import { GroupAccountCard } from '../group-account-card/group-account-card';
import { InHousePayerCard } from '../in-house-payer-card/in-house-payer-card';
import { KbisCertification } from '../kbis-certification/kbis-certification';
import { frenchDay, kbisAgeNote, kbisAgeTone } from '../../comptes-clients/kbis-age-wording';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { parisToday } from '../../shared/paris-today';
import { kbisAgeOf } from '@lfd/backoffice-contracts';
import { UncoveredDeliveryAddresses } from '../uncovered-delivery-addresses/uncovered-delivery-addresses';
import { watchCompanySubjects } from '../../comptes-clients/company-cache/company-subjects';
import { OPENING_PAYMENT_OPTIONS, type OpeningPayment } from './opening-payment';
import { ReplacedWindowsAddresses } from './replaced-windows-addresses';

/** Le seuil où le bandeau de la fiche se resserre aussi. */
const PHONE_QUERY = '(max-width: 768px)';

/**
 * Fiche **détail** d'un compte client (staff) — reflète l'**état d'activation**
 * et permet de le compléter à la place du client (Porte B).
 *
 * **Deux états, une seule page.** Sans identifiant de route, c'est un compte
 * qu'on est en train d'**ouvrir** : les mêmes sections, la même synthèse — vides.
 * Ouvrir un compte et le compléter ne sont pas deux écrans, c'est le même
 * travail à deux instants, et une page jumelle finirait par diverger de sa sœur
 * au premier champ ajouté d'un seul côté.
 *
 * L'identité y est un **formulaire** plutôt qu'une carte à panneau, seule
 * différence irréductible : un panneau modifie une société, et il n'y en a pas
 * encore. Une fois enregistrée, la page devient la fiche **sans navigation
 * visible** — le commercial reste là où il en était.
 *
 * Le composant ne parle qu'à sa **façade** : il lit des signaux et déclenche des
 * gestes. Le chargement, les panneaux et les mutations vivent derrière elle,
 * chacun dans sa classe — les quatre sont fournis **ici** et non à la racine,
 * pour que chaque visite reparte d'une fiche vierge plutôt que de celle d'avant.
 */
@Component({
  selector: 'app-informations-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    FicheClientFacade,
    FicheClientStore,
    FicheClientPanels,
    FicheClientActions,
    ReplacedWindowsAddresses,
  ],
  imports: [
    NgTemplateOutlet,
    KbisCertification,
    GroupAccountCard,
    InHousePayerCard,
    PayerBillingModeCard,
    BillingModeChoice,
    FoldAsideLayoutComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    RouterLink,
    FoldDisclosureComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNavLayoutComponent,
    FoldPageSectionComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    ChorusRoutingCard,
    ChorusServiceCard,
    ExternalOrderNumberCard,
    SeparateInvoiceChoiceCard,
    CompanyReferenceCard,
    CompanyIdentityCard,
    CompanyIdentityFields,
    HolderPicker,
    CompanyContactsCard,
    CompanyAddressesCard,
    CompanyFulfillmentCard,
    CompanyActivationChecklist,
    ActivationAside,
    AccountDeletionZone,
    AccountTerminationZone,
    DeletedAccountBanner,
    PaiementSection,
    PaymentRemovalsZone,
    FollowParentToggle,
    SiteIdentityCard,
    SiteNameCard,
    SitePaymentNote,
    UncoveredDeliveryAddresses,
  ],
  templateUrl: './informations-page.html',
  styleUrl: './informations-page.scss',
})
export class InformationsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** Tout ce que la page lit et déclenche. */
  protected readonly fiche = inject(FicheClientFacade);
  /** Lecture directe du fichier : ce n'est pas une mutation, elle ne passe pas par la façade. */
  private readonly companies = inject(AdminCompaniesService);
  private readonly details = inject(CompanyDetailStore);
  private readonly permissions = inject(PermissionsStore);
  /** Les adresses en zone générée, dont la carte grise les fenêtres du commercial. */
  protected readonly replacedWindows = inject(ReplacedWindowsAddresses);

  /**
   * Les actions d'identité, d'interlocuteurs et d'adresses écrivent sous
   * `b2b_companies:write` ; la fiche s'ouvre dès `:read` (comptabilité,
   * support). Forcé à `true` jusqu'au 2026-10-07 : un lecteur voyait des
   * boutons que le serveur refusait (audit livraisons, § 3.3).
   */
  protected readonly canManage = computed(() => this.permissions.can('b2b_companies:write'));

  private readonly injector = inject(Injector);
  private readonly tabState = injectInformationTab();

  /** Un compte déjà supprimé n'a plus rien à supprimer : son onglet disparaît. */
  protected readonly deletable = computed(() => {
    const company = this.fiche.company();
    return company !== null && company.archivedAt === null;
  });

  /** Ce que la section de paiement dit retirable, montré dans l'onglet Danger. */
  protected readonly removals = computed(() => this.payment()?.dangerous() ?? []);
  protected readonly removing = computed(() => this.payment()?.busy() ?? false);

  protected removePayment(key: PaymentRemovalKey): void {
    void this.payment()?.runDanger(key);
  }

  /** Un compte supprimé garde l'onglet tant qu'il lui reste un crédit ou un mandat. */
  protected readonly hasDangerTab = computed(() => this.deletable() || this.removals().length > 0);

  protected readonly tabItems = computed(() =>
    informationTabs(this.fiche.libSteps(), this.hasDangerTab()),
  );

  /** L'onglet de l'adresse, ou « Identité » quand il n'est pas offert à ce compte. */
  protected readonly activeTab = computed<InformationTab>(() => {
    const wanted = this.tabState.tab();
    return this.tabItems().some((tab) => tab.key === wanted) ? wanted : 'identity';
  });

  protected chooseTab(tab: InformationTab): void {
    void this.tabState.choose(tab);
  }

  /** Saisie d'ouverture — le strict nécessaire pour que la société existe. */
  protected readonly identityDraft = signal<CompanyIdentityDraft>(EMPTY_COMPANY_IDENTITY_DRAFT);
  /** La confirmation de retrait de vérification est-elle ouverte ? */
  protected readonly confirmingRevoke = signal(false);

  /**
   * Le détenteur retenu, à qui l'accès sera ouvert — `null` est **légitime** :
   * le commercial n'a parfois que l'enseigne, et l'adresse arrive plus tard.
   */
  protected readonly holder = signal<HolderChoice | null>(null);

  protected readonly canCreate = computed(() => this.fiche.canOpen(this.identityDraft()));

  /**
   * La nature choisie à l'ouverture — rien de coché d'avance, comme le mode de
   * facturation. Elle n'est pas envoyée : la forme juridique la porte, et la
   * nature ne fait que restreindre les formes proposées.
   */
  protected readonly openingNature = signal<CompanyNature | null>(null);
  protected readonly natureOptions = COMPANY_NATURE_OPTIONS;

  /**
   * Ce qui manque encore à la nature pour ouvrir, ou `''`. Un organisme public
   * exige sa catégorie dès l'ouverture : sans elle, le compte s'ouvrirait comme
   * une entreprise, et Chorus Pro ne serait jamais réclamé.
   */
  protected readonly natureBlocker = computed(() => {
    const nature = this.openingNature();
    if (nature === null) {
      return 'Choisissez la nature du compte : entreprise ou organisme public.';
    }
    if (
      nature === 'public' &&
      natureOfLegalForm(this.identityDraft().formeJuridique) !== 'public'
    ) {
      return "Choisissez la catégorie juridique de l'organisme pour ouvrir le compte.";
    }
    return '';
  });

  /** Change de nature : une forme de l'autre nature ne tient plus, elle s'efface. */
  protected chooseNature(nature: CompanyNature): void {
    this.openingNature.set(nature);
    const draft = this.identityDraft();
    const current = natureOfLegalForm(draft.formeJuridique);
    if (current !== null && current !== nature) {
      this.identityDraft.set({ ...draft, formeJuridique: '' });
    }
  }

  /** Un organisme public : sa fiche Chorus Pro remplace le KBIS. */
  protected readonly isPublic = computed(
    () => natureOfLegalForm(this.fiche.company()?.formeJuridique ?? '') === 'public',
  );

  /**
   * La carte du service Chorus : là où le payeur d'aujourd'hui est public
   * (la société, ou le principal dont elle suit la facturation — le serveur
   * le dit), et partout où une fiche est déjà posée, pour qu'elle reste
   * lisible après un changement de payeur.
   */
  protected readonly showsChorusService = computed(() => {
    const company = this.fiche.company();
    if (company === null) {
      return false;
    }
    return company.chorusServicePayerIsPublic || company.chorusService !== null;
  });

  /** Le mode choisi à l'ouverture — exigé, sauf quand il n'y a rien à choisir ici. */
  protected readonly openingMode = signal<InitialBillingMode>({ kind: 'missing' });
  protected readonly openingModeMissing = computed(() =>
    initialBillingModeMissing(this.openingMode()),
  );
  /**
   * Comment il paiera — rien de coché. Un organisme public n'a pas ce choix : il
   * règle au compte, par virement, et l'activation le pose.
   */
  protected readonly openingPayment = signal<OpeningPayment | null>(null);
  protected readonly paymentOptions = OPENING_PAYMENT_OPTIONS;
  protected readonly openingPaymentMissing = computed(
    () => this.openingNature() !== 'public' && this.openingPayment() === null,
  );
  /** Ouvrir demande l'enseigne, le paiement ET le mode ; la liste d'ouverture ne compte que l'enseigne. */
  protected readonly canOpen = computed(
    () =>
      this.canCreate() &&
      this.natureBlocker() === '' &&
      !this.openingPaymentMissing() &&
      !this.openingModeMissing(),
  );

  /** Le mode choisi à l'activation ; un site suit celui de son principal et n'en choisit pas. */
  protected readonly activationMode = signal<InitialBillingMode>({ kind: 'missing' });
  protected readonly activationModeMissing = computed(
    () =>
      this.fiche.status() === 'pending' &&
      !this.isSite() &&
      initialBillingModeMissing(this.activationMode()),
  );

  /**
   * La synthèse dit ce qui bloque **maintenant** : avant l'ouverture, le seul
   * minimum (le nom d'usage) ; après, ce que le serveur oppose à l'activation —
   * détenteur compris.
   *
   * Elle réclamait la liste complète devant un formulaire vide — KBIS, adresses,
   * règlement — donnant l'impression qu'il fallait tout réunir pour ouvrir, alors
   * qu'un compte s'ouvre justement sans papiers et se complète ensuite.
   */
  protected readonly checklistSteps = computed<readonly CompanyActivationStep[]>(() =>
    this.fiche.draft()
      ? openingSteps(this.identityDraft()).map((step) => ({
          ...step,
          kind: 'action' as const,
        }))
      : this.fiche.libSteps(),
  );

  /** Prêt = « on peut ouvrir » sur un brouillon, « rien ne bloque » ensuite. */
  protected readonly checklistReady = computed(() => {
    if (this.fiche.draft()) {
      return this.canCreate();
    }
    // Sur un compte actif, « Le dossier est complet » au-dessus d'une ligne
    // « RIB du client » se contredirait : rien ne bloque, mais il manque.
    return this.fiche.status() === 'pending'
      ? this.fiche.ready()
      : this.fiche.ready() && this.fiche.libSteps().length === 0;
  });

  /**
   * L'encart a-t-il quelque chose à dire ?
   *
   * Sur un compte **actif dont rien ne manque**, non : annoncer « le dossier est
   * complet » dans un bandeau d'avertissement est du bruit, et l'écran se
   * contredisait — l'intro déclarait le dossier incomplet juste au-dessus de la
   * phrase disant l'inverse. Sur un brouillon et sur un compte en attente, il
   * parle toujours : il y a un geste à obtenir.
   */
  protected readonly showChecklist = computed(
    () =>
      this.fiche.draft() ||
      this.fiche.status() === 'pending' ||
      !this.fiche.ready() ||
      // Une étape NON bloquante a aussi quelque chose à dire à un compte actif :
      // un règlement différé accordé sans RIB ni mandat ne bloque rien, mais
      // on ne prélèvera pas.
      this.fiche.libSteps().length > 0,
  );

  private readonly phone = narrowViewport(PHONE_QUERY);

  /**
   * L'encart et la barre des onglets se collent-ils au bandeau ? Au téléphone, sur
   * un compte créé. Un compte supprimé dit d'abord qu'il l'est : rien ne passe
   * avant son bandeau.
   */
  protected readonly glued = computed(() => this.phone() && this.deletable());

  /** Résilier s'offre à un compte ouvert, en pause comprise : ni en attente, ni déjà clos. */
  protected readonly terminable = computed(
    () => this.fiche.status() !== 'pending' && this.fiche.status() !== 'terminated',
  );

  /**
   * La carte d'état du compte. Au téléphone, le bandeau dit déjà le statut : elle
   * n'y reste que si elle porte un geste à faire — activer, ou rendre l'accès.
   */
  protected readonly showsStatusCard = computed(() => {
    const status = this.fiche.status();
    return !this.fiche.draft() && (!this.glued() || status === 'pending' || status === 'suspended');
  });

  /** L'encart prend-il la forme d'une bande qui se replie ? */
  protected readonly foldsChecklist = computed(() => this.glued() && this.showChecklist());

  /** Déployée d'office sur un compte en attente : ces pièces y sont le travail à faire. */
  protected readonly checklistOpen = linkedSignal(() => this.fiche.status() === 'pending');

  /** La ligne de la bande (mots de Hugo, 2026-12-22). */
  protected readonly checklistSummary = computed(() => {
    const count = this.fiche.libSteps().length;
    if (count === 0) {
      return this.checklistReady() ? 'Dossier complet' : 'Dossier incomplet';
    }
    return `Dossier incomplet · ${count} action${count > 1 ? 's' : ''} à mener`;
  });

  /** La section des moyens de paiement, où se règlent le RIB et le mandat. */
  private readonly payment = viewChild(PaiementSection);
  /** La carte Chorus Pro, que l'étape « Fiche Chorus relevée » amène sous les yeux. */
  private readonly chorus = viewChild(ChorusRoutingCard);

  /**
   * Le geste d'une ligne de l'encart : d'abord l'onglet où l'étape se règle,
   * puis son geste. Le RIB, le mandat et la fiche Chorus n'ont pas de panneau,
   * on amène leur carte sous les yeux — et une carte ne défile qu'affichée,
   * d'où l'attente du rendu.
   */
  protected async onStepAction(key: string): Promise<void> {
    const tab = tabOfStep(key);
    if (tab !== null && tab !== this.activeTab()) {
      await this.tabState.choose(tab);
    }
    if (key === 'means') {
      afterNextRender(() => void this.payment()?.openGrant(), { injector: this.injector });
      return;
    }
    if (key === 'bank_account' || key === 'mandate') {
      afterNextRender(() => this.payment()?.reveal(key), { injector: this.injector });
      return;
    }
    if (key === 'chorus') {
      afterNextRender(() => this.chorus()?.reveal(), { injector: this.injector });
      return;
    }
    this.fiche.openStep(key);
  }

  /**
   * La phrase du « tout est bon », qui doit rester vraie dans les trois
   * situations : avant l'ouverture, sur un compte en attente, sur un compte
   * déjà actif — à qui promettre une activation n'a aucun sens.
   */
  protected readonly readyNote = computed(() => {
    if (this.fiche.draft()) {
      return 'Le minimum est là — vous pouvez ouvrir le compte.';
    }
    return this.fiche.status() === 'pending'
      ? 'Toutes les pièces sont réunies — le compte peut être activé.'
      : 'Le dossier est complet.';
  });

  /**
   * « par Camille Rousseau (commercial), le 12/08/2026 » — ou rien du tout.
   *
   * Une trace incomplète vaut mieux qu'une trace inventée : quand l'annuaire ne
   * connaît pas l'agent, on n'affiche pas son identifiant technique au milieu
   * d'une phrase, on se contente de la date. Le `sub` reste en base pour qui
   * enquête.
   */
  /** Retire la vérification, puis referme la confirmation. */
  protected async revokeCertification(): Promise<void> {
    await this.fiche.revokeKbisCertification();
    this.confirmingRevoke.set(false);
  }

  protected readonly certifiedBy = computed(() => {
    const kbis = this.fiche.company()?.kbis;
    if (kbis === null || kbis === undefined || kbis.certifiedAt === null) {
      return '';
    }
    const date = new Date(kbis.certifiedAt).toLocaleDateString('fr-FR');
    const agent = kbis.certifiedBy?.name ?? '';
    if (agent === '') {
      return ` le ${date}`;
    }
    const role = kbis.certifiedBy?.role ?? '';
    return role === '' ? ` par ${agent}, le ${date}` : ` par ${agent} (${role}), le ${date}`;
  });

  /** Le jour de l'écran, une fois : repère de l'âge de l'extrait. */
  private readonly today = parisToday();

  /** L'âge de l'extrait certifié — `null` s'il n'y a pas d'extrait. */
  private readonly kbisAge = computed(() => {
    const kbis = this.fiche.company()?.kbis;
    return kbis === null || kbis === undefined ? null : kbisAgeOf(kbis.issuedOn, this.today);
  });

  /** « Délivré le 12/08/2026 — extrait de plus de 3 mois. » */
  protected readonly issuedLine = computed(() => {
    const issuedOn = this.fiche.company()?.kbis?.issuedOn ?? null;
    if (issuedOn === null) {
      return 'Date de délivrance inconnue.';
    }
    const age = this.kbisAge();
    const note = age === null ? null : kbisAgeNote(age);
    const delivered = `Délivré le ${frenchDay(issuedOn)}`;
    return note === null ? `${delivered}.` : `${delivered} — ${note.toLowerCase()}.`;
  });

  /** Récent : succès ; plus de 3 mois ou sans date : avertissement ; plus d'un an : alerte. */
  protected readonly issuedTone = computed(() => {
    const age = this.kbisAge();
    return (age === null ? null : kbisAgeTone(age)) ?? 'success';
  });

  /**
   * Un SITE (il suit la facturation de son principal) : identité, adresse de
   * facturation et règlement sont ceux du principal, montrés en lecture.
   */
  protected readonly isSite = computed(() => followsBilling(this.fiche.company()));
  /** La fiche du principal d'un site, lue pour ce qu'on y montre en lecture. */
  protected readonly principal = signal<AdminCompanyDetail | null>(null);

  constructor() {
    this.replacedWindows.follow(() => this.fiche.deliveries());
    effect(() => {
      const parentId = this.isSite() ? (this.fiche.company()?.hierarchy.parent?.id ?? null) : null;
      untracked(() => void this.loadPrincipal(parentId));
    });
    // Lu au `snapshot` : la route ne change pas sous la page, sauf à la
    // création — et là c'est nous qui la réglons.
    void this.fiche.start(this.route.snapshot.paramMap.get('id'));
    // Un compte changé ailleurs : la fiche se relit en place. Une ouverture
    // en cours de saisie n'a rien à relire.
    const draft = inject(FicheClientStore).draft;
    watchCompanySubjects(['companies'], () => (draft() ? Promise.resolve() : this.fiche.reload()));
  }

  /**
   * Ouvre le compte, puis règle l'URL sur sa fiche **sans naviguer** : la page
   * est déjà la bonne, et une navigation la remonterait en haut.
   */
  protected async createAccount(): Promise<void> {
    if (!this.canOpen() || this.fiche.creating()) {
      return;
    }
    // Le détenteur peut manquer : c'est l'ouverture « au téléphone », et il se
    // rattachera depuis la fiche dès que le commercial aura son adresse.
    const id = await this.fiche.openAccount(
      this.identityDraft(),
      this.holder(),
      this.openingMode(),
      this.openingNature() === 'public' ? null : this.openingPayment(),
    );
    if (id !== null) {
      void this.router.navigate(['/comptes-clients', id, 'informations'], { replaceUrl: true });
    }
  }

  /**
   * Ouvre l'extrait dans un onglet — le geste qui donne son sens au bouton
   * « J'ai vérifié cet extrait ». On lit d'abord, on certifie ensuite.
   */
  protected viewKbis(): void {
    void this.withKbis((url) => window.open(url, '_blank', 'noopener'));
  }

  /** Enregistre l'extrait sous son nom. */
  protected downloadKbis(): void {
    const fileName = this.fiche.company()?.kbis?.fileName ?? 'kbis.pdf';
    void this.withKbis((url) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
    });
  }

  /**
   * Récupère le blob authentifié, puis en fait quelque chose. L'`objectURL` est
   * révoqué après un délai : assez pour que l'onglet l'ait chargé, sans garder
   * la référence indéfiniment.
   */
  private async withKbis(use: (objectUrl: string) => void): Promise<void> {
    const company = this.fiche.company();
    if (company === null) {
      return;
    }
    const blob = await this.companies.fetchKbis(company.id);
    const url = URL.createObjectURL(blob);
    use(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** Dépôt du KBIS depuis la synthèse (la seule étape qui prend un fichier). */
  protected onFile(payload: { readonly key: string; readonly file: File }): void {
    void this.fiche.uploadKbis(payload.file);
  }

  protected back(): void {
    void this.router.navigate(['/commercial/comptes-clients']);
  }

  private async loadPrincipal(parentId: string | null): Promise<void> {
    if (parentId === null) {
      this.principal.set(null);
      return;
    }
    this.principal.set((await this.details.get(parentId)) ?? null);
  }
}
