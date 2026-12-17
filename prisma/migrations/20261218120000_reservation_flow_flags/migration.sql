-- Interruptores del flujo de citas. Los valores por defecto conservan el
-- comportamiento anterior: la cita espera el abono y se completa a mano.
ALTER TABLE "business_settings"
  ADD COLUMN "deposit_approval_required" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "auto_complete_enabled" BOOLEAN NOT NULL DEFAULT false;
