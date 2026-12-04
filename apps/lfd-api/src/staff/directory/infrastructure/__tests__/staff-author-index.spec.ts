import { Test } from "@nestjs/testing";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { AUTHOR_INDEX_TTL_MS, type AuthorRow, StaffAuthorIndex } from "../staff-author-index.js";
import { holding, TODAY } from "./fake-staff-prisma.js";

/** La table des fiches, telle que l'index la relit — modifiable dans le dos de l'index. */
class AuthorTable {
  rows: AuthorRow[] = [];
  reads = 0;

  readonly staffSubjectAlias = {
    findMany: (): Promise<readonly { sub: string; staffUserId: string }[]> => Promise.resolve([]),
  };

  readonly staffUser = {
    findMany: (): Promise<readonly AuthorRow[]> => {
      this.reads += 1;
      return Promise.resolve(this.rows);
    },
  };
}

function author(firstName: string, lastName: string): AuthorRow {
  return {
    id: "staff_1",
    firstName,
    lastName,
    jobTitle: "Comptable",
    auth0Id: "staff-e2e",
    ...holding("admin"),
  };
}

async function build(table: AuthorTable, clock: FixedClock): Promise<StaffAuthorIndex> {
  const moduleRef = await Test.createTestingModule({
    providers: [
      { provide: PrismaService, useValue: table },
      { provide: Clock, useValue: clock },
      StaffAuthorIndex,
    ],
  }).compile();
  return moduleRef.get(StaffAuthorIndex);
}

describe("StaffAuthorIndex", () => {
  /**
   * Régression : une fiche renommée en base, hors du geste qui vide l'index
   * (semis, `TRUNCATE` du harnais e2e), restait nommée de son ancien nom tant
   * que l'index n'était pas oublié — « déclaré par Opérateur E2E » au lieu de
   * « par Claire Compta ».
   */
  it("un auteur renommé se lit sous son nouveau nom une fois l'index oublié", async () => {
    const table = new AuthorTable();
    table.rows = [author("Opérateur", "E2E")];
    const index = await build(table, new FixedClock(TODAY));
    expect((await index.rowsFor(["staff-e2e"])).get("staff-e2e")?.firstName).toBe("Opérateur");

    table.rows = [author("Claire", "Compta")];
    index.forgetAll();

    expect((await index.rowsFor(["staff-e2e"])).get("staff-e2e")?.lastName).toBe("Compta");
  });

  it("garde le nom lu jusqu'à son échéance, puis relit la base", async () => {
    const table = new AuthorTable();
    table.rows = [author("Opérateur", "E2E")];
    const clock = new FixedClock(TODAY);
    const index = await build(table, clock);
    await index.rowsFor(["staff_1"]);
    table.rows = [author("Claire", "Compta")];

    expect((await index.rowsFor(["staff_1"])).get("staff_1")?.firstName).toBe("Opérateur");
    clock.advanceMs(AUTHOR_INDEX_TTL_MS + 1);
    expect((await index.rowsFor(["staff_1"])).get("staff_1")?.firstName).toBe("Claire");
    expect(table.reads).toBe(2);
  });

  it("une référence inconnue ne relance la base qu'une fois par lecture", async () => {
    const table = new AuthorTable();
    const index = await build(table, new FixedClock(TODAY));
    await index.rowsFor(["sub-client"]);
    await index.rowsFor(["sub-client"]);
    expect(table.reads).toBe(2);
  });
});
