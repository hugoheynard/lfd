import { Test } from "@nestjs/testing";

import {
  InMemoryStampSource,
  testStampedCaches,
} from "../../../../platform/cache/__tests__/cache-doubles.js";
import { StampedCaches } from "../../../../platform/cache/stamped-caches.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { type AuthorRow, StaffAuthorIndex } from "../staff-author-index.js";
import { holding } from "./fake-staff-prisma.js";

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

/** L'estampille du sujet `staff`, posée ; un test la fait monter pour simuler une écriture. */
function staffStamps(): InMemoryStampSource {
  const source = new InMemoryStampSource();
  source.stamps.set("staff", "1");
  return source;
}

async function build(
  table: AuthorTable,
  stamps: InMemoryStampSource = staffStamps(),
): Promise<StaffAuthorIndex> {
  const moduleRef = await Test.createTestingModule({
    providers: [
      { provide: PrismaService, useValue: table },
      { provide: StampedCaches, useValue: testStampedCaches(stamps) },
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
    const index = await build(table);
    expect((await index.rowsFor(["staff-e2e"])).get("staff-e2e")?.firstName).toBe("Opérateur");

    table.rows = [author("Claire", "Compta")];
    index.forgetAll();

    expect((await index.rowsFor(["staff-e2e"])).get("staff-e2e")?.lastName).toBe("Compta");
  });

  it("garde le nom lu tant que l'estampille du staff ne bouge pas, puis relit la base", async () => {
    const table = new AuthorTable();
    table.rows = [author("Opérateur", "E2E")];
    const stamps = staffStamps();
    const index = await build(table, stamps);
    await index.rowsFor(["staff_1"]);
    table.rows = [author("Claire", "Compta")];

    expect((await index.rowsFor(["staff_1"])).get("staff_1")?.firstName).toBe("Opérateur");
    stamps.stamps.set("staff", "2");
    expect((await index.rowsFor(["staff_1"])).get("staff_1")?.firstName).toBe("Claire");
    expect(table.reads).toBe(2);
  });

  it("une référence inconnue ne relance la base qu'une fois par lecture", async () => {
    const table = new AuthorTable();
    const index = await build(table);
    await index.rowsFor(["sub-client"]);
    await index.rowsFor(["sub-client"]);
    expect(table.reads).toBe(2);
  });
});
