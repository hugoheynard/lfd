-- ───────────────────────────────────────────────────────────────────────────
-- LA VALIDATION DE LA FACTURE CARTE À PAYER — le CHECK posé `NOT VALID` par
-- 20261226130000 est validé ici, dans un dossier à part.
--
-- Prisma envoie un dossier comme un seul lot, donc une seule transaction : le
-- verrou `ACCESS EXCLUSIVE` de l'`ADD CONSTRAINT` y serait gardé pendant le
-- parcours. Seul ici, `VALIDATE` parcourt `invoice` sous `SHARE UPDATE
-- EXCLUSIVE`, qui laisse lire et écrire. Toutes les factures 48 existantes
-- portent un déjà payé (vérifié par 20261226130000) : la validation ne
-- refuse rien.
--
-- Retour arrière : aucun à jouer ; celui de 20261226130000 retire le CHECK.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice" VALIDATE CONSTRAINT "invoice_card_to_pay_has_due_on";
