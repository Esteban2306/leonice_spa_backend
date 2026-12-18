import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { FindReservationsQueryDto } from './find-reservations-query.dto';

describe('FindReservationsQueryDto.statuses', () => {
  it('acepta varios estados separados por coma', async () => {
    const dto = plainToInstance(FindReservationsQueryDto, {
      statuses: 'CONFIRMADA,CITA_EN_CURSO',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.statuses).toEqual(['CONFIRMADA', 'CITA_EN_CURSO']);
  });

  it('rechaza un estado que no existe', async () => {
    const dto = plainToInstance(FindReservationsQueryDto, {
      statuses: 'CONFIRMADA,INVENTADO',
    });
    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('ignora los espacios entre estados', async () => {
    const dto = plainToInstance(FindReservationsQueryDto, {
      statuses: 'CONFIRMADA, CITA_EN_CURSO',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.statuses).toEqual(['CONFIRMADA', 'CITA_EN_CURSO']);
  });
});
