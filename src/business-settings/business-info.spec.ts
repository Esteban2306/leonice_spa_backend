import {
  EVENT_DESCRIPTION_MAX,
  EVENT_NAME_MAX,
  EVENT_PRIZES_MAX,
} from '../promo-events/dto/promo-event.dto';
import { BusinessSettingsService } from './business-settings.service';
import {
  BUSINESS_INFO_MAPPING_RULES,
  buildBotBusinessInfo,
  businessInfoEventPayload,
  whatsappLink,
} from './business-info';
import { EVENT_TYPES } from '../common/events/constants/event.types';
import { ConduitOutboxListener } from '../conduit/listeners/conduit-outbox.listener';
import type { PrismaService } from '../infrastructure/database/prisma.service';

const SETTINGS = {
  depositAmount: 50,
  depositInstructions: 'Nequi 300 000 0000 a nombre de Leonice.',
  depositPolicy: 'El anticipo separa el cupo.',
  cancellationPolicy: 'Cancelar con 24 horas.',
  address: 'Calle 1 # 2-3',
  additionalInfo: null,
  assessmentOffer: null,
  nailsContactPhone: null,
  lashBrowContactPhone: null,
};

const WINDOWS = [
  { dayOfWeek: 1, startMinute: 8 * 60, endMinute: 12 * 60 },
  { dayOfWeek: 1, startMinute: 14 * 60, endMinute: 18 * 60 },
  { dayOfWeek: 6, startMinute: 9 * 60, endMinute: 13 * 60 },
];

describe('payload del hook business.info.updated', () => {
  const payload = businessInfoEventPayload(
    buildBotBusinessInfo(SETTINGS, WINDOWS),
  );

  it('presenta el anticipo en pesos y el horario en una línea', () => {
    expect(payload.deposit_amount).toBe(`$${(50000).toLocaleString('es-CO')}`);
    expect(payload.schedule).toContain(
      'lunes 8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.',
    );
    expect(payload.schedule).toContain('sábado 9:00 a. m. a 1:00 p. m.');
    expect(payload.schedule).toContain('domingo cerrado');
  });

  it('el WhatsApp de Leo nunca llega al bot: ni en los datos del negocio ni en el hook', () => {
    const info = buildBotBusinessInfo(
      { ...SETTINGS, ownerContactPhone: '+57 310 000 1122' } as never,
      WINDOWS,
    );
    expect(JSON.stringify(info)).not.toContain('1122');
    expect(JSON.stringify(payload)).not.toContain('1122');
    expect(Object.values(BUSINESS_INFO_MAPPING_RULES)).not.toContain(
      'negocio.whatsapp_de_leo',
    );
  });

  it('la valoración solo llega al bot si el administrador la escribió', () => {
    expect(payload.assessment_offer).toBe('');
    expect(
      businessInfoEventPayload(
        buildBotBusinessInfo({ ...SETTINGS, assessmentOffer: '   ' }, WINDOWS),
      ).assessment_offer,
    ).toBe('');
    expect(
      businessInfoEventPayload(
        buildBotBusinessInfo(
          {
            ...SETTINGS,
            assessmentOffer: ' La valoración capilar no tiene costo. ',
          },
          WINDOWS,
        ),
      ).assessment_offer,
    ).toBe('La valoración capilar no tiene costo.');
  });

  it('un dato borrado viaja como cadena vacía para que Conduit no conserve el anterior', () => {
    expect(payload.additional_info).toBe('');
    const cleared = businessInfoEventPayload(
      buildBotBusinessInfo(
        { ...SETTINGS, depositAmount: null, address: null },
        WINDOWS,
      ),
    );
    expect(cleared.deposit_amount).toBe('');
    expect(cleared.address).toBe('');
  });

  it('cada campo del payload tiene regla de mapeo hacia una variable negocio.* y viceversa', () => {
    expect(Object.keys(BUSINESS_INFO_MAPPING_RULES).sort()).toEqual(
      Object.keys(payload).sort(),
    );
    for (const target of Object.values(BUSINESS_INFO_MAPPING_RULES)) {
      expect(target).toMatch(/^negocio\.[a-z_]+$/);
    }
  });
});

describe('BusinessSettingsService.update', () => {
  const build = (options: {
    previous?: { slotHoldEnabled: boolean } | null;
    upsert?: jest.Mock;
  }) => {
    const upsert =
      options.upsert ??
      jest.fn().mockResolvedValue({ id: 'default', ...SETTINGS });
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = {
      businessSettings: {
        findUnique: jest.fn().mockResolvedValue(options.previous ?? null),
        upsert,
      },
      reservation: { updateMany },
    };
    const publish = jest.fn();
    const service = new BusinessSettingsService(
      {
        client: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) },
      } as unknown as PrismaService,
      { publish } as never,
    );
    return { service, upsert, updateMany, publish };
  };

  it('guarda y avisa que la información del negocio cambió', async () => {
    const { service, upsert, publish } = build({});
    await expect(service.update({ address: 'Nueva' }, 'u1')).resolves.toEqual({
      id: 'default',
      ...SETTINGS,
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(EVENT_TYPES.BUSINESS_INFO_CHANGED, {
      source: 'settings',
    });
  });

  it('si guardar falla no avisa', async () => {
    const { service, publish } = build({
      upsert: jest.fn().mockRejectedValue(new Error('db')),
    });
    await expect(service.update({ address: 'x' })).rejects.toThrow('db');
    expect(publish).not.toHaveBeenCalled();
  });

  it('al apagar el cupo con tiempo, las pendientes con reloj vuelven a ocupar sin plazo', async () => {
    const { service, updateMany } = build({
      previous: { slotHoldEnabled: true },
    });
    await service.update({ slotHoldEnabled: false });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        status: 'PENDIENTE_DEPOSITO',
        depositClockStartedAt: { not: null },
      },
      data: {
        depositExpiresAt: null,
        depositClockStartedAt: null,
        slotHeldUntil: null,
      },
    });
  });

  it('rechaza que las horas totales sean menores o iguales a las del cupo', async () => {
    const { service, upsert } = build({});
    await expect(
      service.update({ slotHoldHours: 40, pendingCancelHours: 36 }),
    ).rejects.toThrow('mayores');
    await expect(service.update({ slotHoldHours: 36 })).rejects.toThrow(
      'mayores',
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it('solo al pasar de encendido a apagado: cualquier otro guardado no toca las citas', async () => {
    for (const [previous, dto] of [
      [{ slotHoldEnabled: false }, { slotHoldEnabled: false }],
      [null, { slotHoldEnabled: false }],
      [{ slotHoldEnabled: true }, { address: 'x' }],
      [{ slotHoldEnabled: false }, { slotHoldEnabled: true }],
    ] as const) {
      const { service, updateMany } = build({ previous });
      await service.update(dto);
      expect(updateMany).not.toHaveBeenCalled();
    }
  });
});

describe('ConduitOutboxListener.handleBusinessInfoChanged', () => {
  it('encola business.info.updated con la información vigente', async () => {
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const listener = new ConduitOutboxListener(
      { enqueue } as never,
      {
        forBot: () => Promise.resolve(buildBotBusinessInfo(SETTINGS, WINDOWS)),
      } as never,
    );
    await listener.handleBusinessInfoChanged();
    expect(enqueue).toHaveBeenCalledWith(
      'business.info.updated',
      expect.objectContaining({
        address: 'Calle 1 # 2-3',
        deposit_instructions: SETTINGS.depositInstructions,
      }),
    );
  });

  it('los eventos vigentes llegan al bot y sin eventos el dato queda vacío', () => {
    const withEvent = businessInfoEventPayload(
      buildBotBusinessInfo(SETTINGS, WINDOWS, [
        {
          name: 'Rifa de aniversario',
          description: 'Por cada visita recibes una boleta para la rifa.',
          prizes: 'Kit de productos y un ritual completo',
          endsAt: new Date('2026-11-30T23:59:59-05:00'),
        },
      ]),
    );
    expect(withEvent.active_events).toBe(
      'Rifa de aniversario (hasta el 30 de noviembre): Por cada visita recibes una boleta para la rifa. Premios: Kit de productos y un ritual completo',
    );
    expect(BUSINESS_INFO_MAPPING_RULES.active_events).toBe(
      'negocio.eventos_vigentes',
    );
    expect(
      businessInfoEventPayload(buildBotBusinessInfo(SETTINGS, WINDOWS))
        .active_events,
    ).toBe('');
  });

  it('un evento con todos sus textos al máximo cabe en los 500 caracteres que el bot lee de cada dato', () => {
    const payload = businessInfoEventPayload(
      buildBotBusinessInfo(SETTINGS, WINDOWS, [
        {
          name: 'n'.repeat(EVENT_NAME_MAX),
          description: 'd'.repeat(EVENT_DESCRIPTION_MAX),
          prizes: 'p'.repeat(EVENT_PRIZES_MAX),
          endsAt: new Date('2026-09-30T23:59:59-05:00'),
        },
      ]),
    );
    expect(payload.active_events.length).toBeLessThanOrEqual(500);
  });
});

describe('redirección a la agenda de otro número', () => {
  const base = {
    depositAmount: null,
    depositInstructions: null,
    depositPolicy: null,
    cancellationPolicy: null,
    address: null,
    additionalInfo: null,
    assessmentOffer: null,
    nailsContactPhone: null,
    lashBrowContactPhone: null,
  };

  it('arma un enlace wa.me con el mensaje ya escrito y el indicativo de Colombia', () => {
    expect(whatsappLink('300 123 4567', 'Hola, uñas')).toBe(
      'https://wa.me/573001234567?text=Hola%2C%20u%C3%B1as',
    );
    expect(whatsappLink('+57 300 123 4567', 'x')).toBe(
      'https://wa.me/573001234567?text=x',
    );
    expect(whatsappLink('+1 415 555 0100', 'x')).toBe(
      'https://wa.me/14155550100?text=x',
    );
  });

  it('rechaza números que producirían un enlace roto', () => {
    expect(whatsappLink('601 234 5678', 'x')).toBeNull(); // fijo sin +
    expect(whatsappLink('03001234567', 'x')).toBeNull(); // 0 inicial
    expect(whatsappLink('573001234567', 'x')).toContain('wa.me/573001234567');
    expect(whatsappLink('+3001234567', 'x')).toContain('wa.me/3001234567');
  });

  it('un número vacío o inválido no redirige', () => {
    expect(whatsappLink(null, 'x')).toBeNull();
    expect(whatsappLink('', 'x')).toBeNull();
    expect(whatsappLink('12', 'x')).toBeNull();
    expect(whatsappLink('1'.repeat(16), 'x')).toBeNull();
  });

  it('cada categoría usa su número y el evento los entrega como variables (vacías si no hay)', () => {
    const info = buildBotBusinessInfo(
      { ...base, nailsContactPhone: '3001234567', lashBrowContactPhone: null },
      [],
    );
    expect(info.nailsAgendaLink).toContain('wa.me/573001234567');
    expect(info.lashBrowAgendaLink).toBeNull();
    const payload = businessInfoEventPayload(info);
    expect(payload.nails_agenda).toContain('wa.me/573001234567');
    expect(payload.lash_brow_agenda).toBe('');
  });

  it('sin números configurados el bot atiende como siempre', () => {
    const payload = businessInfoEventPayload(buildBotBusinessInfo(base, []));
    expect(payload.nails_agenda).toBe('');
    expect(payload.lash_brow_agenda).toBe('');
  });
});

describe('regla de tiempo del anticipo', () => {
  const base = {
    depositAmount: 35,
    depositInstructions: 'Nequi 300 123 4567',
    depositPolicy: 'El anticipo no es reembolsable.',
    cancellationPolicy: null,
    address: null,
    additionalInfo: null,
    assessmentOffer: null,
    nailsContactPhone: null,
    lashBrowContactPhone: null,
  };

  it('apagada: el plazo sigue siendo "cuando puedas" y la política no cambia', () => {
    const info = buildBotBusinessInfo(base, []);
    expect(info.depositDeadline).toContain('cuando puedas');
    expect(info.depositPolicy).toBe('El anticipo no es reembolsable.');
  });

  it('encendida: el plazo y la política explican las 12 y 36 horas', () => {
    const info = buildBotBusinessInfo(
      {
        ...base,
        slotHoldEnabled: true,
        slotHoldHours: 12,
        pendingCancelHours: 36,
      },
      [],
    );
    expect(info.depositDeadline).toContain('12 horas');
    expect(info.depositDeadline).toContain('36 horas');
    expect(info.depositDeadline).toContain('se cancela');
    expect(info.depositPolicy).toContain('El anticipo no es reembolsable.');
    expect(info.depositPolicy).toContain('se libera');
  });
});
