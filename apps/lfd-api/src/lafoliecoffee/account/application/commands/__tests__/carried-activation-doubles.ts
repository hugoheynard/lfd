import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { Clock } from "../../../../../platform/time/clock.js";
import { CompanyFollowsReader } from "../../../domain/ports/company-follows.reader.js";
import { CompanyReachability } from "../../../domain/ports/company-reachability.js";
import type { CompanyRepository } from "../../../domain/ports/company.repository.js";
import { PendingCarriedSitesReader } from "../../../domain/ports/pending-carried-sites.reader.js";
import type { FollowPeriod } from "../../../domain/value-objects/follow-period.js";
import { CarriedSiteActivation } from "../../services/carried-site-activation.js";
import { CarriedSitesCascade } from "../../services/carried-sites-cascade.js";
import type { AccountHierarchyLock } from "../../../domain/ports/account-hierarchy.lock.js";
import type { StaffDirectory } from "../../../domain/ports/staff-directory.js";
import {
  CallLog,
  InMemoryCompanies,
  KnownStaff,
  RecordingHierarchyLock,
} from "./hierarchy-doubles.js";

/**
 * Les doubles de l'activation d'un site porté — des classes qui héritent des
 * ports. `CarriedSiteActivation` elle-même n'est jamais doublée : c'est la
 * vraie, sur des ports doublés, pour que la règle éprouvée soit celle qui
 * tourne.
 */

/** Les comptes joignables : ceux nommés ici, et aucun autre. */
export class FixedReachability extends CompanyReachability {
  readonly asked: string[] = [];
  constructor(private readonly reachable: ReadonlySet<string> = new Set()) {
    super();
  }
  isReachable(companyId: string): Promise<boolean> {
    this.asked.push(companyId);
    return Promise.resolve(this.reachable.has(companyId));
  }
}

/** Aucun suivi : rien n'est porté. */
export class NoFollows extends CompanyFollowsReader {
  followsAt(): Promise<FollowPeriod | null> {
    return Promise.resolve(null);
  }
}

/** Les sites en attente que chaque principal porte, écrits par le test. */
export class FixedPendingSites extends PendingCarriedSitesReader {
  readonly asked: string[] = [];
  constructor(private readonly byPrincipal: ReadonlyMap<string, readonly string[]> = new Map()) {
    super();
  }
  pendingBillingFollowersOf(parentId: string): Promise<readonly string[]> {
    this.asked.push(parentId);
    return Promise.resolve(this.byPrincipal.get(parentId) ?? []);
  }
}

/** La vraie activation, sur les ports que le test lui donne. */
export function carriedActivation(ports: {
  readonly companies: CompanyRepository;
  readonly follows?: CompanyFollowsReader;
  readonly reachability?: CompanyReachability;
  readonly clock?: Clock;
  readonly events?: DomainEventPublisher;
}): CarriedSiteActivation {
  return new CarriedSiteActivation(
    ports.companies,
    ports.follows ?? new NoFollows(),
    ports.reachability ?? new FixedReachability(),
    ports.clock ?? new FixedClock(new Date(0)),
    ports.events ?? new RecordingPublisher(),
  );
}

/**
 * Une activation qui ne trouve aucun site : pour les suites dont l'activation
 * portée n'est pas le sujet. Ses lectures vont à un dépôt vide, jamais à
 * celui du test — son journal d'appels reste intact.
 */
export function inertCarriedActivation(): CarriedSiteActivation {
  return carriedActivation({ companies: new InMemoryCompanies(new CallLog(), new Map()) });
}

/** Une cascade qui ne trouve aucun site, pour la même raison. */
export function inertCarriedCascade(): CarriedSitesCascade {
  return new CarriedSitesCascade(
    new FixedPendingSites(),
    inertCarriedActivation(),
    new FixedClock(new Date(0)),
  );
}

/**
 * Les trois ports qu'un geste de contact du staff a gagnés (le verrou, l'annuaire,
 * l'activation portée), inertes : pour les suites dont ils ne sont pas le sujet.
 */
export function inertStaffContactPorts(): readonly [
  AccountHierarchyLock,
  StaffDirectory,
  CarriedSiteActivation,
] {
  return [new RecordingHierarchyLock(new CallLog()), new KnownStaff(), inertCarriedActivation()];
}
