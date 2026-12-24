-- LES TEXTES LÉGAUX, PARTAGÉS PAR LES APPLICATIONS
-- documentation/legal/les-textes-legaux.md
--
-- Un brouillon par texte, et des versions publiées que rien ne réécrit : l'achat de
-- billets cite celle qui a été acceptée. ADDITIVE : un schéma neuf, et un droit neuf
-- que rien n'accorde ici — il s'accorde à l'écran (`/admin/staff-roles`).

CREATE SCHEMA IF NOT EXISTS "legal_texts";

CREATE TABLE "legal_texts"."legal_text" (
    "id" TEXT NOT NULL,
    "application" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "draft" JSONB,
    "version" INTEGER NOT NULL,

    CONSTRAINT "legal_text_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_text_kind_known"
      CHECK ("kind" IN ('sales_terms', 'terms_of_use', 'privacy', 'legal_notice'))
);

CREATE UNIQUE INDEX "legal_text_application_holder_kind_key"
  ON "legal_texts"."legal_text"("application", "holder", "kind");

CREATE TABLE "legal_texts"."published_version" (
    "id" TEXT NOT NULL,
    "legal_text_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "sha256" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL,
    "published_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "published_version_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "published_version_number_positive" CHECK ("number" > 0),
    CONSTRAINT "published_version_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "published_version_legal_text_id_fkey" FOREIGN KEY ("legal_text_id")
      REFERENCES "legal_texts"."legal_text"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "published_version_legal_text_id_number_key"
  ON "legal_texts"."published_version"("legal_text_id", "number");

CREATE FUNCTION "legal_texts"."published_version_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une version publiée ne se réécrit pas et ne se supprime pas : des commandes la citent (published_version %).', OLD."id"
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "published_version_kept"
  BEFORE UPDATE OR DELETE ON "legal_texts"."published_version"
  FOR EACH ROW EXECUTE FUNCTION "legal_texts"."published_version_kept"();

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_legal';
