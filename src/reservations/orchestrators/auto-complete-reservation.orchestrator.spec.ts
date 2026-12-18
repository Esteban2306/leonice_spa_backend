import { ReservationStatus } from '@prisma/client';
import { EVENT_TYPES } from '../../common/events/constants/event.types';
import { AUTO_COMPLETE_GRACE_MS } from '../domain/reservation-timing.constants';
import { AutoCompleteReservationOrchestrator } from './auto-complete-reservation.orchestrator';

const NOW = new Date('2026-12-18T20:00:00Z');

function build(options: { enabled: boolean; ids?: string[]; lost?: string[] }) {
  const prisma = {
    client: {
      businessSettings: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ autoCompleteEnabled: options.enabled }),
      },
    },
  };
  const repository = {
    findOverdueInProgressIds: jest.fn().mockResolvedValue(options.ids ?? []),
    updateStatusIfCurrent: jest
      .fn()
      .mockImplementation((id: string) =>
        Promise.resolve(!(options.lost ?? []).includes(id)),
      ),
    findById: jest.fn().mockImplementation((id: string) =>
      Promise.resolve({
        id,
        clientId: 'c1',
        treatmentId: 't1',
        categoryId: 'k1',
      }),
    ),
  };
  const eventBus = { publish: jest.fn() };
  const orchestrator = new AutoCompleteReservationOrchestrator(
    prisma as never,
    repository as never,
    eventBus as never,
  );
  return { orchestrator, repository, eventBus };
}

describe('cierre automático de citas', () => {
  it('con el interruptor apagado no toca nada', async () => {
    const { orchestrator, repository } = build({ enabled: false, ids: ['a'] });
    expect(await orchestrator.sweep(NOW)).toBe(0);
    expect(repository.findOverdueInProgressIds).not.toHaveBeenCalled();
    expect(repository.updateStatusIfCurrent).not.toHaveBeenCalled();
  });

  it('cierra solo las que terminaron hace más del margen y avisa una vez por cita', async () => {
    const { orchestrator, repository, eventBus } = build({
      enabled: true,
      ids: ['a', 'b'],
    });
    expect(await orchestrator.sweep(NOW)).toBe(2);
    expect(repository.findOverdueInProgressIds).toHaveBeenCalledWith(
      new Date(NOW.getTime() - AUTO_COMPLETE_GRACE_MS),
      expect.any(Number),
    );
    expect(repository.updateStatusIfCurrent).toHaveBeenCalledWith(
      'a',
      ReservationStatus.CITA_EN_CURSO,
      { status: ReservationStatus.COMPLETADA, completedAt: NOW },
    );
    expect(eventBus.publish).toHaveBeenCalledTimes(2);
    expect(eventBus.publish).toHaveBeenCalledWith(
      EVENT_TYPES.RESERVATION_COMPLETED,
      expect.objectContaining({ reservationId: 'a' }),
    );
  });

  it('si otra acción ganó la carrera no la cuenta ni publica el evento', async () => {
    const { orchestrator, eventBus } = build({
      enabled: true,
      ids: ['a', 'b'],
      lost: ['a'],
    });
    expect(await orchestrator.sweep(NOW)).toBe(1);
    expect(eventBus.publish).toHaveBeenCalledTimes(1);
  });

  it('un fallo en una cita no detiene a las demás', async () => {
    const { orchestrator, repository } = build({
      enabled: true,
      ids: ['a', 'b'],
    });
    repository.updateStatusIfCurrent
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(true);
    expect(await orchestrator.sweep(NOW)).toBe(1);
  });
});
