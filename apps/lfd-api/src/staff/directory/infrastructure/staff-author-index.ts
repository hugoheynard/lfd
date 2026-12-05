import { Injectable } from "@nestjs/common";

import type { StampedCache } from "../../../platform/cache/stamped-cache.js";
import { StampedCaches } from "../../../platform/cache/stamped-caches.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HELD_ROLE_SELECT, type HeldRoleRow } from "../../permissions/infrastructure/held-role.js";

/** La seule clé : l'index entier. */
const INDEX_KEY = "index";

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
}

/**
 * **L'annuaire des auteurs, gardé en mémoire de l'instance.** Une centaine de
 * lectures affichent « fait par … » ; chacune relisait la table des `sub` puis
 * les fiches, à chaque appel, pour des noms qui ne changent presque jamais.
 *
 * L'index tient TOUTES les fiches et tous les `sub` — le staff se compte en
 * dizaines —, gardé sous l'estampille du sujet `staff` (plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`,
 * § 3.3) : une fiche, un rôle ou un `sub` qui change le fait relire, sur
 * toutes les instances. Il se relit aussi quand une référence **jamais
 * cherchée depuis la dernière lecture** reste introuvable. Une référence déjà
 * cherchée en vain (le `sub` d'un client, un auteur système) ne relance rien
 * jusqu'à la lecture suivante.
 *
 * Le coût d'une vue ne dépend donc pas de ce qu'elle contient, seulement du
 * moment — ce que `pricing-budget.e2e-spec.ts` demande.
 */
@Injectable()
export class StaffAuthorIndex {
  private readonly index: StampedCache<string, Snapshot>;

  constructor(
    private readonly prisma: PrismaService,
    caches: StampedCaches,
  ) {
    this.index = caches.create({
      subject: "staff",
      audience: "staff",
      capacity: 2,
      load: () => this.read(),
    });
  }

  /** Résout chaque référence dans l'ordre du port : id, table des `sub`, `auth0_id`. */
  async rowsFor(references: readonly string[]): Promise<ReadonlyMap<string, AuthorRow>> {
    const kept = await this.index.get(INDEX_KEY);
    const fresh = references.filter(
      (reference) => resolve(kept, reference) === undefined && !kept.unknown.has(reference),
    );
    const snapshot = fresh.length > 0 ? await this.read() : kept;
    const found = new Map<string, AuthorRow>();
    for (const reference of references) {
      const row = resolve(snapshot, reference);
      if (row === undefined) {
        kept.unknown.add(reference);
        snapshot.unknown.add(reference);
      } else {
        found.set(reference, row);
      }
    }
    return found;
  }

  /** Oublie l'index : la prochaine lecture repart de la base. */
  forgetAll(): void {
    void this.index.forget();
  }

  private async read(): Promise<Snapshot> {
    const aliases = await this.prisma.staffSubjectAlias.findMany({
      select: { sub: true, staffUserId: true },
    });
    const rows: readonly AuthorRow[] = await this.prisma.staffUser.findMany({
      select: AUTHOR_SELECT,
    });
    return {
      byId: new Map(rows.map((row) => [row.id, row])),
      bySub: new Map(rows.flatMap((row) => (row.auth0Id === null ? [] : [[row.auth0Id, row]]))),
      aliasOf: new Map(aliases.map((alias) => [alias.sub, alias.staffUserId])),
      unknown: new Set(),
    };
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
