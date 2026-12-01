import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { ExternalOrderNumberScopeView, ExternalOrderNumberSiteView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { frenchDay } from '../../comptes-clients/kbis-age-wording';

type LoadState = 'loading' | 'ready' | 'error';

/** Le choix d'un site : suivre son principal, ou déroger dans un sens. */
export type SiteChoice = 'inherit' | 'yes' | 'no';

/** Ce que la carte règle : un principal et ses sites, un site, ou une société seule. */
export type ScopeKind = 'principal' | 'site' | 'alone';

const SITE_CHOICES: readonly { readonly value: SiteChoice; readonly label: string }[] = [
  { value: 'inherit', label: 'Comme le principal' },
  { value: 'yes', label: 'Oui' },
  { value: 'no', label: 'Non' },
];

/** La dérogation rangée → le choix de l'écran. */
export function choiceOf(override: boolean | null): SiteChoice {
  if (override === null) {
    return 'inherit';
  }
  return override ? 'yes' : 'no';
}

/** Le choix de l'écran → la dérogation à envoyer (`null` : rendre le site à l'héritage). */
function enabledOf(choice: SiteChoice): boolean | null {
  return choice === 'inherit' ? null : choice === 'yes';
}

/**
 * « Référence demandée : oui (comme le principal) » ; `null` : la valeur du
 * principal n'est pas connue de l'écran (un site qui déroge aujourd'hui).
 */
function effectiveLine(effective: boolean | null, choice: SiteChoice): string {
  if (effective === null) {
    return 'Référence demandée : selon la case « Concerne aussi ses sites » de son principal.';
  }
  const answer = effective ? 'oui' : 'non';
  const why = choice === 'inherit' ? 'comme le principal' : 'réglé pour ce site';
  return `Référence demandée à la commande : ${answer} (${why}).`;
}

/**
 * **« Ce client donne une référence de commande »** — le numéro du bon de
 * commande de son logiciel d'achats, que la saisie lui demande (facultatif) et
 * que nos documents recopient (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`, § 1,
 * § 1).
 *
 * Trois formes, lues sur le réglage que le serveur rend :
 *
 * - **un principal** : sa case, « concerne aussi ses sites », et chaque site
 *   « comme le principal », « oui » ou « non » — seuls les sites changés
 *   partent, un site absent de la demande n'est pas touché ;
 * - **un site** : sa valeur en vigueur et son choix, posé sur le site
 *   lui-même — oui, non, ou « comme le principal » (`own: null`), qui retire
 *   sa dérogation ;
 * - **une société seule** : sa case.
 *
 * Écrire demande le droit de la fiche (`b2b_companies:write`) ; sans lui, la
 * carte se lit sans rien pouvoir changer.
 */
@Component({
  selector: 'app-external-order-number-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './external-order-number-card.html',
  styleUrl: './external-order-number-card.scss',
})
export class ExternalOrderNumberCard {
  private readonly companies = inject(AdminCompaniesService);

  readonly companyId = input.required<string>();
  /** Le droit d'écrire la fiche (`b2b_companies:write`). */
  readonly canManage = input(false);

  protected readonly choices = SITE_CHOICES;

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<ExternalOrderNumberScopeView | null>(null);

  protected readonly own = signal(false);
  protected readonly sitesInherit = signal(false);
  /** Le choix de chaque site d'un principal, par identifiant. */
  protected readonly siteChoices = signal<ReadonlyMap<string, SiteChoice>>(new Map());
  /** Le choix d'un site, sur sa propre fiche. */
  protected readonly siteChoice = signal<SiteChoice>('inherit');

  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly kind = computed<ScopeKind>(() => {
    const view = this.view();
    if (view === null || view.parentCompanyId === null) {
      return view !== null && view.sites.length > 0 ? 'principal' : 'alone';
    }
    return 'site';
  });

  /** Les sites dont le choix a changé, tels qu'ils partiront. */
  private readonly changedSites = computed(() => {
    const choices = this.siteChoices();
    return (this.view()?.sites ?? []).flatMap((site) => {
      const choice = choices.get(site.siteId) ?? choiceOf(site.override);
      return choice === choiceOf(site.override) ? [] : [{ siteId: site.siteId, choice }];
    });
  });

  /** Enregistrer n'est cliquable que si quelque chose a changé. */
  protected readonly modified = computed(() => {
    const view = this.view();
    if (view === null) {
      return false;
    }
    if (this.kind() === 'site') {
      return this.siteChoice() !== choiceOf(view.own);
    }
    return (
      this.own() !== (view.own ?? false) ||
      this.sitesInherit() !== view.sitesInherit ||
      this.changedSites().length > 0
    );
  });

  protected readonly canSave = computed(
    () => this.canManage() && this.modified() && !this.saving(),
  );

  /** La valeur que la passation applique aujourd'hui à cette société. */
  protected readonly effectiveNow = computed(() =>
    this.view()?.effective === true
      ? 'Oui : le champ « Votre référence de commande » paraît à la commande.'
      : 'Non : la commande ne demande pas de référence.',
  );

  /**
   * Sur un site : ce que son choix donnerait. « Comme le principal » ne se
   * chiffre que si le site suit déjà son principal — sa valeur en vigueur est
   * alors celle de l'héritage ; sinon l'écran ne la connaît pas.
   */
  protected readonly siteLine = computed(() => {
    const choice = this.siteChoice();
    const view = this.view();
    if (choice !== 'inherit') {
      return effectiveLine(choice === 'yes', choice);
    }
    return effectiveLine(view !== null && view.own === null ? view.effective : null, choice);
  });

  /** « Réglé le 01/12/2026 par Camille Rousseau (commercial). » — vide, jamais réglé. */
  protected readonly recordedLine = computed(() => {
    const view = this.view();
    if (view === null || view.recordedAt === null) {
      return '';
    }
    const actor = view.recordedBy;
    const by =
      actor === null || actor.name === ''
        ? ''
        : actor.role === ''
          ? ` par ${actor.name}`
          : ` par ${actor.name} (${actor.role})`;
    return `Réglé le ${frenchDay(view.recordedAt.slice(0, 10))}${by}.`;
  });

  constructor() {
    effect(() => {
      const id = this.companyId();
      untracked(() => void this.load(id));
    });
  }

  /** Le choix d'un site d'un principal, tel que l'écran le montre. */
  protected choiceFor(site: ExternalOrderNumberSiteView): SiteChoice {
    return this.siteChoices().get(site.siteId) ?? choiceOf(site.override);
  }

  /** Ce que le choix d'un site donnerait, avec la case « concerne aussi ses sites » de l'écran. */
  protected siteHint(site: ExternalOrderNumberSiteView): string {
    const choice = this.choiceFor(site);
    return effectiveLine(choice === 'inherit' ? this.sitesInherit() : choice === 'yes', choice);
  }

  protected setSite(siteId: string, choice: SiteChoice): void {
    this.siteChoices.update((choices) => new Map(choices).set(siteId, choice));
  }

  protected async load(companyId: string = this.companyId()): Promise<void> {
    this.state.set('loading');
    this.refusal.set(null);
    try {
      const view = await this.companies.externalOrderNumberScope(companyId);
      this.adopt(view);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async save(): Promise<void> {
    const view = this.view();
    if (view === null || !this.canSave()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.send(view);
      await this.load(view.companyId);
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(error, 'Le réglage de la référence de commande n’a pas été enregistré.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  /** Le brouillon repart de ce que le serveur dit. */
  private adopt(view: ExternalOrderNumberScopeView): void {
    this.view.set(view);
    this.own.set(view.own ?? false);
    this.sitesInherit.set(view.sitesInherit);
    this.siteChoices.set(new Map());
    this.siteChoice.set(choiceOf(view.own));
  }

  private async send(view: ExternalOrderNumberScopeView): Promise<void> {
    if (this.kind() !== 'site') {
      await this.companies.setExternalOrderNumberScope(view.companyId, {
        own: this.own(),
        sitesInherit: this.sitesInherit(),
        siteOverrides: this.changedSites().map(({ siteId, choice }) => ({
          siteId,
          enabled: enabledOf(choice),
        })),
      });
      return;
    }
    // Sur un site : oui, non, ou `null` — il suit de nouveau son principal.
    await this.companies.setExternalOrderNumberScope(view.companyId, {
      own: enabledOf(this.siteChoice()),
      sitesInherit: false,
      siteOverrides: [],
    });
  }
}
