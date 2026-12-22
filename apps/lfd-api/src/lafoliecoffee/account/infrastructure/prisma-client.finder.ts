import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  ClientFinder,
  type FoundClients,
  type FoundCompany,
  type FoundContact,
} from "../domain/ports/client-finder.js";
import type { ClientSearchTerm } from "../domain/value-objects/client-search-term.js";
import { PHONE_KEY } from "./particular-sql.js";

const ACCENTED = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿ";
const PLAIN = "aaaaaaceeeeiiiinooooouuuuyy";

/** Sans casse ni accent — le même pli que {@link ClientSearchTerm}. */
function folded(text: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(${text}), ${ACCENTED}, ${PLAIN})`;
}

/** Chaque mot se trouve dans le texte. `strpos` et non `ILIKE` : un `_` tapé reste un `_`. */
function hasEveryWord(text: Prisma.Sql, words: readonly string[]): Prisma.Sql {
  if (words.length === 0) {
    return Prisma.sql`FALSE`;
  }
  return Prisma.join(
    words.map((word) => Prisma.sql`strpos(${folded(text)}, ${word}) > 0`),
    " AND ",
  );
}

function hasNumber(column: Prisma.Sql, digits: string | null): Prisma.Sql {
  return digits === null ? Prisma.sql`FALSE` : Prisma.sql`strpos(${column}, ${digits}) > 0`;
}

/**
 * Adaptateur de la recherche des clients : deux requêtes, l'une par nature de
 * proposition. Toutes les tables lues sont à ce contexte.
 */
@Injectable()
export class PrismaClientFinder extends ClientFinder {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async search(term: ClientSearchTerm, limit: number): Promise<FoundClients> {
    const [companies, contacts] = await Promise.all([
      this.companies(term, limit),
      this.contacts(term, limit),
    ]);
    return { companies, contacts };
  }

  private companies(term: ClientSearchTerm, limit: number): Promise<FoundCompany[]> {
    const text = Prisma.sql`concat_ws(' ', c.enseigne, c.raison_sociale, c.reference)`;
    return this.prisma.$queryRaw<FoundCompany[]>`
      SELECT c.id AS "companyId", c.raison_sociale AS "raisonSociale", c.enseigne, c.reference
      FROM public.companies c
      WHERE c.archived_at IS NULL
        AND ((${hasEveryWord(text, term.words)})
          OR ${hasNumber(Prisma.sql`c.siret`, term.digits)}
          OR ${hasNumber(Prisma.sql`c.siren`, term.digits)})
      ORDER BY lower(coalesce(nullif(btrim(c.enseigne), ''), c.raison_sociale)), c.id
      LIMIT ${limit}
    `;
  }

  /** `u` est l'alias que `PHONE_KEY` attend. */
  private contacts(term: ClientSearchTerm, limit: number): Promise<FoundContact[]> {
    const text = Prisma.sql`concat_ws(' ', u.first_name, u.last_name, u.email)`;
    return this.prisma.$queryRaw<FoundContact[]>`
      WITH people AS (
        SELECT id AS company_id, contact_prenom AS first_name, contact_nom AS last_name,
               contact_email AS email, contact_telephone AS phone, 1 AS rank
        FROM public.companies
        UNION ALL
        SELECT company_id, prenom, nom, email, telephone, 2 FROM public.company_contacts
        UNION ALL
        SELECT m.company_id, p.first_name, p.last_name, p.email, p.phone, 3
        FROM public.memberships m JOIN public.users p ON p.id = m.user_id
        WHERE p.status <> 'disabled'
      ), found AS (
        SELECT DISTINCT ON (u.company_id, person)
               u.company_id, u.first_name, u.last_name, u.email,
               coalesce(nullif(lower(btrim(u.email)), ''),
                        lower(u.first_name || ' ' || u.last_name)) AS person
        FROM people u
        WHERE (${hasEveryWord(text, term.words)})
           OR ${hasNumber(PHONE_KEY, term.phoneKey)}
        ORDER BY u.company_id, person, u.rank
      )
      SELECT c.id AS "companyId", c.raison_sociale AS "raisonSociale", c.enseigne,
             f.first_name AS "firstName", f.last_name AS "lastName", f.email
      FROM found f JOIN public.companies c ON c.id = f.company_id
      WHERE c.archived_at IS NULL
      ORDER BY lower(f.first_name), lower(f.last_name), c.id
      LIMIT ${limit}
    `;
  }
}
