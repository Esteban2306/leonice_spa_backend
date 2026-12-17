import type { PrismaService } from '../../infrastructure/database/prisma.service';

/**
 * ¿Hay que aprobar el comprobante para confirmar la cita? Sin ajuste guardado
 * se conserva el flujo anterior (sí).
 */
export async function readDepositApprovalRequired(
  prisma: PrismaService,
): Promise<boolean> {
  const settings = await prisma.client.businessSettings.findUnique({
    where: { id: 'default' },
    select: { depositApprovalRequired: true },
  });
  return settings?.depositApprovalRequired ?? true;
}

export interface SlotHoldConfig {
  enabled: boolean;
  slotHoldHours: number;
  pendingCancelHours: number;
  /** Nulo = sin tope de citas pendientes por clienta. */
  maxPendingPerClient: number | null;
}

/** Ajustes del cupo con tiempo y del tope de citas pendientes. Por defecto, todo apagado. */
export async function readSlotHoldConfig(
  prisma: PrismaService,
): Promise<SlotHoldConfig> {
  const settings = await prisma.client.businessSettings.findUnique({
    where: { id: 'default' },
    select: {
      slotHoldEnabled: true,
      slotHoldHours: true,
      pendingCancelHours: true,
      maxPendingPerClient: true,
    },
  });
  return {
    enabled: settings?.slotHoldEnabled ?? false,
    slotHoldHours: settings?.slotHoldHours ?? 12,
    pendingCancelHours: settings?.pendingCancelHours ?? 36,
    maxPendingPerClient: settings?.maxPendingPerClient ?? null,
  };
}
