-- Les clés des billets, créées par le serveur (documentation/folie-event/plan-cles-des-billets.md, § 2).
-- Additif : une table neuve. Le secret est scellé ; la moitié publique du QR est en clair.
-- Une clé retirée garde sa ligne : aucune ne s'efface.

CREATE TYPE "folie_event"."ticketing_key_purpose" AS ENUM ('ticket_qr', 'access_link');

CREATE TABLE "folie_event"."ticketing_key" (
  "id" TEXT NOT NULL,
  "purpose" "folie_event"."ticketing_key_purpose" NOT NULL,
  "secret_sealed" TEXT NOT NULL,
  "public_spki" TEXT,
  "signs_from" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "created_by" TEXT,
  "withdrawn_at" TIMESTAMPTZ(3),
  "withdrawn_by" TEXT,

  CONSTRAINT "ticketing_key_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticketing_key_public_for_qr" CHECK (
    ("purpose" = 'ticket_qr') = ("public_spki" IS NOT NULL)
  ),
  CONSTRAINT "ticketing_key_withdrawal_whole" CHECK (
    ("withdrawn_at" IS NULL) = ("withdrawn_by" IS NULL)
  )
);
