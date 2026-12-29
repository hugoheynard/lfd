import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { EventDetailView, EventKind, ReviseEventPayload } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldViewToggleComponent,
  type FoldTabItem,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventCustomerStep } from '../event-customer-step/event-customer-step';
import { applicationsLabel, eventDays, eventPeriodLabel, movedEnd } from '../event-format';
import { EventOrganizerField } from '../event-organizer-field/event-organizer-field';
import { EventOrdersCard } from '../event-orders-card/event-orders-card';
import { EventQuoteCard } from '../event-quote-card/event-quote-card';
import { identityOf, lastDayOf, revisionOf } from '../event-revision';
import {
  arrivalStep,
  EVENT_STEPS,
  eventStepTabs,
  factsOf,
  neighbour,
  stepLabel,
  stepSentence,
  type EventStep,
} from '../event-steps';
import { runningSupplyLabel } from '../event-supply';
import { EventsService } from '../events.service';
import { FunctionSheetsCard } from '../function-sheets-card/function-sheets-card';

type LoadState = 'loading' | 'error' | 'ready';

/** Les étapes, puis l'archivage, qui n'en est pas une. */
type EventTab = EventStep | 'danger';

const DANGER_TAB: FoldTabItem<EventTab> = { key: 'danger', label: 'Zone de danger' };

/**
 * **Un événement** (`documentation/evenements/les-evenements.md`, § 4 et § 7),
 * en **procédure** (Hugo, 2026-12-26) : l'événement, son client, ses commandes,
 * ses fiches de fonction, son devis. L'état de chaque étape se lit sur ce qui est
 * enregistré ; aucune n'est fermée, on revient sur une étape faite. Sans onglet
 * dans l'adresse, la page s'ouvre sur la première à remplir. Un événement archivé ne bouge plus : le serveur le
 * refuse, l'écran ne le propose pas.
 *
 * `fold-tab-panel` cache son contenu sans le détruire : une saisie en cours
 * survit au changement d'onglet.
 */
@Component({
  selector: 'app-event-page',
  imports: [
    EventCustomerStep,
    EventOrdersCard,
    EventOrganizerField,
    EventQuoteCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    FoldViewToggleComponent,
    FunctionSheetsCard,
  ],
  templateUrl: './event-page.html',
  styleUrl: './event-page.scss',
})
export class EventPage {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();
  /** Le paramètre `onglet` de l'adresse. */
  readonly onglet = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly event = signal<EventDetailView | null>(null);
  /** La saisie — publique pour que la spec joue la modification sans le DOM de fold. */
  readonly draftName = signal('');
  readonly draftDate = signal('');
  readonly draftEndDate = signal('');
  readonly draftKind = signal<EventKind | null>(null);
  readonly draftOrganizer = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly archived = computed(() => this.event()?.archivedAt != null);
  /** Le droit d'écrire, archivé ou non : seul l'effacement d'un client sans compte s'y fie. */
  protected readonly canErase = computed(() => this.permissions.can('events:write'));
  protected readonly editable = computed(() => this.canErase() && !this.archived());
  protected readonly title = computed(() => this.event()?.name ?? 'Événement');
  protected readonly subtitle = computed(() => {
    const event = this.event();
    return event === null
      ? ''
      : `${eventPeriodLabel(event)} · ${applicationsLabel(event.applications)}`;
  });

  protected readonly kinds: readonly FoldViewToggleOption[] = [
    { value: 'customer', icon: 'customer-account', label: 'Pour un client' },
    { value: 'internal', icon: 'store', label: 'Interne' },
  ];
  /** Ce que les étapes lisent de l'événement enregistré ; la saisie en cours n'y compte pas. */
  protected readonly facts = computed(() => {
    const event = this.event();
    return event === null ? null : factsOf(event);
  });
  protected readonly tabs = computed<readonly FoldTabItem<EventTab>[]>(() => {
    const facts = this.facts();
    const steps = facts === null ? [] : eventStepTabs(facts);
    return this.editable() ? [...steps, DANGER_TAB] : steps;
  });
  /** L'étape d'arrivée, fixée à l'ouverture : enregistrer ne change pas d'étape sous les yeux. */
  private readonly arrival = signal<EventStep>('evenement');
  protected readonly tab = linkedSignal<EventTab>(
    () => askedTab(this.onglet(), this.editable()) ?? this.arrival(),
  );
  /** L'étape ouverte, ou `null` sur la zone de danger. */
  protected readonly step = computed<EventStep | null>(() => {
    const tab = this.tab();
    return tab === 'danger' ? null : tab;
  });
  protected readonly progress = computed(() => {
    const facts = this.facts();
    const step = this.step();
    return facts === null || step === null ? '' : stepSentence(facts, step);
  });
  protected readonly previous = computed(() => this.neighbourOf(-1));
  protected readonly next = computed(() => this.neighbourOf(1));
  protected readonly labelOf = stepLabel;
  protected readonly orderTerms = computed(() => this.facts()?.orderTerms ?? null);
  protected readonly contact = computed(() => this.facts()?.contact ?? null);
  protected readonly orders = computed(() => this.facts()?.orders ?? []);
  /** Les commandes de l'atelier en cours, nommées : l'API refuse alors de déplacer ou d'archiver. */
  protected readonly running = computed(() => runningSupplyLabel(this.orders()));
  /** Les jours enregistrés : ce sont eux que les commandes et les fiches se partagent. */
  protected readonly days = computed(() => {
    const event = this.event();
    return event === null ? [] : eventDays(event.date, lastDayOf(event));
  });
  protected readonly reversed = computed(
    () => this.draftEndDate() !== '' && this.draftEndDate() < this.draftDate(),
  );
  /** Le client et le devis lisent des routes à eux : ils ne se montent qu'à leur première ouverture. */
  protected readonly opened = linkedSignal<EventTab, ReadonlySet<EventTab>>({
    source: this.tab,
    computation: (tab, previous) => new Set([...(previous?.value ?? []), tab]),
  });

  /** Ce qui a changé par rapport à l'événement lu — `null` si rien, ou une saisie qui ne peut pas partir. */
  protected readonly revision = computed<ReviseEventPayload | null>(() => {
    const event = this.event();
    return event === null
      ? null
      : revisionOf(identityOf(event), {
          name: this.draftName(),
          date: this.draftDate(),
          endDate: this.draftEndDate(),
          kind: this.draftKind(),
          organizerId: this.draftOrganizer(),
        });
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  /** Changer le premier jour déplace l'événement : le dernier suit, la durée est gardée. */
  chooseStart(day: string): void {
    this.draftEndDate.update((end) => movedEnd(end, this.draftDate(), day));
    this.draftDate.set(day);
  }

  protected chooseKind(value: string): void {
    if (value === 'internal' || value === 'customer') {
      this.draftKind.set(value);
    }
  }

  private neighbourOf(offset: -1 | 1): EventStep | null {
    const step = this.step();
    return step === null ? null : neighbour(step, offset);
  }

  /** L'onglet vit dans l'adresse : un lien partagé et un rechargement y ramènent. */
  protected selectTab(tab: EventTab): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { onglet: tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Relit le détail sans repasser par le chargement : la page et ses saisies restent. */
  protected async refresh(): Promise<void> {
    try {
      this.apply(await this.api.detail(this.id()));
    } catch (error) {
      this.notify.error(error, 'L’événement n’a pas pu être relu.');
    }
  }

  protected async save(): Promise<void> {
    const payload = this.revision();
    if (payload === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      await this.api.revise(this.id(), payload);
      this.notify.success('Événement enregistré.');
      await this.refresh();
    } catch (error) {
      this.notify.refused(error, 'L’événement n’a pas pu être enregistré.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Archiver : rejouable côté serveur, puis retour à la table. */
  async archive(): Promise<void> {
    try {
      await this.api.archive(this.id());
      this.notify.success('Événement archivé.');
      await this.router.navigate(['/evenements']);
    } catch (error) {
      this.notify.refused(error, 'L’événement n’a pas pu être archivé.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const event = await this.api.detail(id);
      this.apply(event);
      this.arrival.set(arrivalStep(factsOf(event)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Relire suit un geste d'un autre onglet : un nom ou une date en cours de saisie reste. */
  private apply(event: EventDetailView): void {
    const known = this.event();
    const before = known?.id === event.id ? identityOf(known) : null;
    const after = identityOf(event);
    follow(this.draftName, before?.name, after.name);
    follow(this.draftDate, before?.date, after.date);
    follow(this.draftEndDate, before?.endDate, after.endDate);
    follow(this.draftKind, before?.kind, after.kind);
    follow(this.draftOrganizer, before?.organizerId, after.organizerId);
    this.event.set(event);
  }
}

/** L'onglet que demande l'adresse ; `null` : inconnu, ou fermé à cette personne. */
function askedTab(asked: string | undefined, editable: boolean): EventTab | null {
  if (asked === 'danger') {
    return editable ? 'danger' : null;
  }
  return EVENT_STEPS.find((step) => step === asked) ?? null;
}

/** Une saisie intacte suit l'événement relu ; `before` absent : c'est la première lecture. */
function follow<T>(draft: WritableSignal<T>, before: T | undefined, after: T): void {
  if (before === undefined || draft() === before) {
    draft.set(after);
  }
}
