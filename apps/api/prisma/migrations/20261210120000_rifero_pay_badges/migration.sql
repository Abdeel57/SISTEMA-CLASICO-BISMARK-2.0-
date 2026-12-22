-- Insignias «Aceptamos» (Stripe, Klarna, Afterpay, Amazon Pay, Google Pay,
-- Samsung Pay) que el rifero muestra bajo sus métodos de pago.
ALTER TABLE "RiferoProfile" ADD COLUMN "payBadges" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
