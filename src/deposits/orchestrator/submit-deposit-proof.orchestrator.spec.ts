import { DepositStatus, ReservationStatus } from '@prisma/client';
import { EVENT_TYPES } from 'src/common/events/constants/event.types';
import { SubmitDepositProofOrchestrator } from './submit-deposit-proof.orchestrator';
import { normalizePhone } from 'src/clients/utils/normalize-phone.util';
import type { SubmitParams } from '../types/deposits.types';

const today = new Date().toLocaleDateString('en-CA', {
  timeZone: 'America/Bogota',
});

const verification = (fields: Record<string, unknown>) => ({
  conduitVerificationId: 'v1',
  verificationStatus: 'VERIFIED' as const,
  verificationData: { reasonCodes: [], fields },
});

const goodFields = {
  amount: 35000,
  date: today,
  destination: '3001234567',
};

function build(approvalRequired: boolean) {
  const deposit = {
    id: 'dep-1',
    status: DepositStatus.PENDIENTE,
    imageUrl: 'https://img',
  };
  const reservation = {
    id: 'res-1',
    status: ReservationStatus.PENDIENTE_DEPOSITO,
    clientId: 'c1',
    scheduledStart: new Date(),
    client: { phone: normalizePhone('3001112233') },
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ status: 'PENDIENTE_DEPOSITO' }]),
  };
  const prisma = {
    client: {
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
      depositRecord: { count: jest.fn().mockResolvedValue(1) },
      businessSettings: {
        findUnique: jest.fn().mockResolvedValue({
          depositApprovalRequired: approvalRequired,
          depositAmount: 35,
          depositInstructions: 'Nequi 300 123 4567',
        }),
      },
    },
  };
  const eventBus = { publish: jest.fn() };
  const approve = {
    executeTransfer: jest
      .fn()
      .mockResolvedValue({ approvedReservationIds: ['res-1'] }),
  };
  const strategy = { submitProof: jest.fn().mockResolvedValue(deposit) };
  const orchestrator = new SubmitDepositProofOrchestrator(
    prisma as never,
    { supersedePendingProofs: jest.fn() } as never,
    {
      findByIdWithClientPhone: jest.fn().mockResolvedValue(reservation),
    } as never,
    {} as never,
    { execute: jest.fn() } as never,
    eventBus as never,
    approve as never,
  );
  const run = (fields: Record<string, unknown> | null) =>
    orchestrator.execute({
      strategy,
      reservationId: 'res-1',
      phone: '3001112233',
      preUploadedImage: { url: 'u', publicId: 'p' },
      ...(fields && { verification: verification(fields) }),
    } as unknown as SubmitParams);
  return { run, approve, eventBus };
}

describe('SubmitDepositProofOrchestrator - aprobación automática', () => {
  it('aprueba sola la cita cuando el comprobante pasa los filtros', async () => {
    const { run, approve, eventBus } = build(false);
    const result = await run(goodFields);
    expect(result.autoConfirmedReservationIds).toEqual(['res-1']);
    expect(approve.executeTransfer).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationId: 'res-1',
        amount: 35,
        minimum: 35,
      }),
    );
    expect(eventBus.publish).not.toHaveBeenCalled();
  });

  it('deja en revisión un comprobante que no pasa un filtro', async () => {
    const { run, approve, eventBus } = build(false);
    await run({ ...goodFields, amount: 10000 });
    expect(approve.executeTransfer).not.toHaveBeenCalled();
    expect(eventBus.publish).toHaveBeenCalledWith(
      EVENT_TYPES.DEPOSIT_SUBMITTED_FOR_REVIEW,
      expect.anything(),
    );
  });

  it('deja en revisión un comprobante sin verificación', async () => {
    const { run, approve } = build(false);
    await run(null);
    expect(approve.executeTransfer).not.toHaveBeenCalled();
  });

  it('con la aprobación manual requerida nunca aprueba sola', async () => {
    const { run, approve, eventBus } = build(true);
    await run(goodFields);
    expect(approve.executeTransfer).not.toHaveBeenCalled();
    expect(eventBus.publish).toHaveBeenCalled();
  });

  it('si la aprobación falla, el comprobante queda en revisión', async () => {
    const { run, approve, eventBus } = build(false);
    approve.executeTransfer.mockRejectedValue(new Error('boom'));
    await expect(run(goodFields)).resolves.toBeDefined();
    expect(eventBus.publish).toHaveBeenCalledWith(
      EVENT_TYPES.DEPOSIT_SUBMITTED_FOR_REVIEW,
      expect.anything(),
    );
  });
});
