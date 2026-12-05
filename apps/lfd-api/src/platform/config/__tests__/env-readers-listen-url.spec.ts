import { optionalListenUrl } from "../env-readers.js";

/** Écrit `process.env`, comme ses voisins ; la clé est restaurée après chaque cas. */
describe("optionalListenUrl — DATABASE_LFD_LISTEN_URL", () => {
  const NAME = "DATABASE_LFD_LISTEN_URL";
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env[NAME];
  });
  afterEach(() => {
    if (saved === undefined) {
      delete process.env[NAME];
    } else {
      process.env[NAME] = saved;
    }
  });

  it("absente : null, l'écoute reste éteinte (aucune déduction)", () => {
    delete process.env[NAME];
    expect(optionalListenUrl()).toBeNull();
  });

  it("posée : rendue telle quelle, identifiants et paramètres compris", () => {
    process.env[NAME] = "postgresql://u%40x:p@db.prisma.io:5432/db?sslmode=require";
    expect(optionalListenUrl()).toBe("postgresql://u%40x:p@db.prisma.io:5432/db?sslmode=require");
  });

  it("posée invalide : refus au démarrage qui nomme la variable", () => {
    process.env[NAME] = "prisma+postgres://x";
    expect(() => optionalListenUrl()).toThrow(/DATABASE_LFD_LISTEN_URL/);
  });
});
