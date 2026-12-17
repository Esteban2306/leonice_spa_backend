-- Cupo con tiempo para las citas pendientes de abono. Todo es opcional o con
-- valores por defecto que conservan el comportamiento actual: sin
-- slot_hold_enabled nadie recibe plazos y la cita ocupa su cupo sin límite.
ALTER TABLE "reservations" ADD COLUMN "slot_held_until" TIMESTAMP(3);

ALTER TABLE "business_settings"
  ADD COLUMN "slot_hold_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "slot_hold_hours" INTEGER NOT NULL DEFAULT 12,
  ADD COLUMN "pending_cancel_hours" INTEGER NOT NULL DEFAULT 36,
  ADD COLUMN "max_pending_per_client" INTEGER;
