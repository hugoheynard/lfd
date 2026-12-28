import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const BLOCK = resolve(process.cwd(), "src/folie-event");
const ALLOWED = [
  "programme/posters/infrastructure/prisma-poster-carriers.ts",
  "programme/posters/media/poster-media-carriers.ts",
  "programme/programme.module.ts",
];

/** `PosterCarriers` lit sans périmètre : un autre appelant franchirait le mur entre sociétés. */
it("seul l'adaptateur de la médiathèque lit les affiches sans périmètre", () => {
  const callers = readdirSync(BLOCK, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !file.includes("__tests__"))
    .filter((file) =>
      /from ".*\/poster-carriers\.js"/u.test(readFileSync(join(BLOCK, file), "utf8")),
    );
  expect(callers.sort()).toEqual(ALLOWED);
});
