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
