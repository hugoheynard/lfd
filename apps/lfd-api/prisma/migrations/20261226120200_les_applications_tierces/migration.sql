-- ───────────────────────────────────────────────────────────────────────────
-- LES APPLICATIONS TIERCES — la liste réglable des applications qui encaissent
-- à notre place.
--
-- Plan documentation/commandes/passation/plan-modes-de-reglement-particulier.md,
-- § 2 (lot B1). ADDITIVE : une table neuve, vide. Elle ne s'efface pas : une
-- application retirée s'archive (`archived_at`). Aucune clé étrangère ne la
-- vise : une commande en garde l'id et une copie du nom.
--
-- L'index unique sur `lower(btrim(name))` refuse deux noms égaux sans casse
-- ni espaces, y compris deux créations simultanées que l'agrégat seul
-- laisserait passer. Il vaut aussi pour une application archivée : un nom
-- archivé se désarchive, il ne se recrée pas.
--
-- Retour arrière : `prisma/rollback/20261226120200_les_applications_tierces.sql`.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

CREATE TABLE "public"."third_party_apps" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL,
  "created_by_staff_id" TEXT NOT NULL,

  CONSTRAINT "third_party_apps_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "third_party_apps_name_shape" CHECK (
    btrim("name") <> '' AND char_length("name") <= 60
  )
);

CREATE UNIQUE INDEX "third_party_apps_name_normalized_key"
  ON "public"."third_party_apps" (lower(btrim("name")));
