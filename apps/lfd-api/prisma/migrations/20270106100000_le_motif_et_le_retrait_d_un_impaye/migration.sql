-- LE MOTIF ET LE RETRAIT D'UNE DÉCLARATION D'IMPAYÉ. Additif : une colonne
-- nullable, et une valeur de plus admise. Aucune ligne n'est réécrite — le
-- registre reste en ajout seul, et les déclarations déjà inscrites restent
-- sans motif, ce qu'elles sont.
--
-- `withdrawn` retire la déclaration d'impayé en vigueur : la facture reprend
-- l'état qu'elle aurait sans elle. Ce n'est pas `paid`, qui l'emporterait sur
-- un rejet bancaire.
--
-- RETOUR ARRIÈRE : une API d'avant lit `withdrawn` comme « payée », ce qui
-- masque un rejet bancaire ou une carte non réglée — au retour arrière comme
-- pendant la bascule. Les lignes ne s'effacent pas : le geste à faire, et la
-- requête qui trouve les pièces, sont dans `prisma/rollback/`, sous le même nom.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice_payment_declaration" ADD COLUMN "reason" TEXT;

ALTER TABLE "public"."invoice_payment_declaration"
    DROP CONSTRAINT "invoice_payment_declaration_state_known",
    ADD CONSTRAINT "invoice_payment_declaration_state_known"
        CHECK ("state" IN ('unpaid', 'paid', 'withdrawn')),
    ADD CONSTRAINT "invoice_payment_declaration_reason_known"
        CHECK (
            "reason" IS NULL
            OR (
                "state" = 'unpaid'
                AND "reason" IN ('bank_rejection', 'client_unreachable', 'delivery_dispute', 'other')
            )
        );
