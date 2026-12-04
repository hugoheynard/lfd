import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import { HELD_ROLE_SELECT, type HeldRoleRow } from "../../permissions/infrastructure/held-role.js";

/**
 * Combien de temps l'index sert sans se relire. Un nom ou un rôle d'auteur
 * changé sur une AUTRE instance s'y voit au plus tard après ce délai ; sur
 * celle-ci, le geste qui l'a changé vide l'index tout de suite.
 */
export const AUTHOR_INDEX_TTL_MS = 60_000;

const AUTHOR_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  ...HELD_ROLE_SELECT,
  jobTitle: true,
  auth0Id: true,
} as const;

/** Une fiche telle que l'annuaire des auteurs la lit. */
export interface AuthorRow extends HeldRoleRow {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly jobTitle: string;
  readonly auth0Id: string | null;
}

interface Snapshot {
  readonly byId: ReadonlyMap<string, AuthorRow>;
  readonly bySub: ReadonlyMap<string, AuthorRow>;
  readonly aliasOf: ReadonlyMap<string, string>;
  /** Les références cherchées sans succès depuis cette lecture. */
  readonly unknown: Set<string>;
  readonly expiresAt: number;
}

/**
 * **L'annuaire des auteurs, gardé en mémoire de l'instance.** Une centaine de
 * lectures affichent « fait par … » ; chacune relisait la table des `sub` puis
 * les fiches, à chaque appel, pour des noms qui ne changent presque jamais.
 *
 * L'index tient TOUTES les fiches et tous les `sub` — le staff se compte en
 * dizaines. Il se relit :
 *
 * - après {@link AUTHOR_INDEX_TTL_MS} ;
 * - quand une référence **jamais cherchée depuis la dernière lecture** reste
 *   introuvable : une fiche créée ou liée à l'instant doit se nommer tout de
 *   suite. Une référence déjà cherchée en vain (le `sub` d'un client, un
 *   auteur système) ne relance rien jusqu'à la lecture suivante ;
 * - quand un geste du staff vide les caches d'accès ({@link forgetAll}).
 *
 * Le coût d'une vue ne dépend donc pas de ce qu'elle contient, seulement du
 * moment — ce que `pricing-budget.e2e-spec.ts` demande.
 */
@Injectable()
export class StaffAuthorIndex {
  private snapshot: Snapshot | null = null;
  private loading: Promise<Snapshot> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** Résout chaque référence dans l'ordre du port : id, table des `sub`, `auth0_id`. */
  async rowsFor(references: readonly string[]): Promise<ReadonlyMap<string, AuthorRow>> {
    let snapshot = await this.current();
    const fresh = references.filter(
      (reference) => resolve(snapshot, reference) === undefined && !snapshot.unknown.has(reference),
    );
    if (fresh.length > 0) {
      snapshot = await this.reload(snapshot);
    }
    const found = new Map<string, AuthorRow>();
    for (const reference of references) {
      const row = resolve(snapshot, reference);
      if (row === undefined) {
        snapshot.unknown.add(reference);
      } else {
        found.set(reference, row);
      }
    }
    return found;
  }

  /** Oublie l'index : la prochaine lecture repart de la base. */
  forgetAll(): void {
    this.snapshot = null;
  }

  private current(): Promise<Snapshot> {
    const snapshot = this.snapshot;
    if (snapshot !== null && snapshot.expiresAt > this.nowMs()) {
      return Promise.resolve(snapshot);
    }
    return this.reload(snapshot);
  }

  /** Une seule lecture à la fois : des appels simultanés partagent la même. */
  private reload(seen: Snapshot | null): Promise<Snapshot> {
    if (this.snapshot !== seen && this.snapshot !== null) {
      return Promise.resolve(this.snapshot);
    }
    if (this.loading === null) {
      this.loading = this.read().finally(() => {
        this.loading = null;
      });
    }
    return this.loading;
  }

  private async read(): Promise<Snapshot> {
    const aliases = await this.prisma.staffSubjectAlias.findMany({
      select: { sub: true, staffUserId: true },
    });
    const rows: readonly AuthorRow[] = await this.prisma.staffUser.findMany({
      select: AUTHOR_SELECT,
    });
    const snapshot: Snapshot = {
      byId: new Map(rows.map((row) => [row.id, row])),
      bySub: new Map(rows.flatMap((row) => (row.auth0Id === null ? [] : [[row.auth0Id, row]]))),
      aliasOf: new Map(aliases.map((alias) => [alias.sub, alias.staffUserId])),
      unknown: new Set(),
      expiresAt: this.nowMs() + AUTHOR_INDEX_TTL_MS,
    };
    this.snapshot = snapshot;
    return snapshot;
  }

  private nowMs(): number {
    return this.clock.now().getTime();
  }
}

function resolve(snapshot: Snapshot, reference: string): AuthorRow | undefined {
  const aliased = snapshot.aliasOf.get(reference);
  return (
    snapshot.byId.get(reference) ??
    (aliased === undefined ? undefined : snapshot.byId.get(aliased)) ??
    snapshot.bySub.get(reference)
  );
}
