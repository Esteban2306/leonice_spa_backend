import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validation/date-input.validators';
import {
  AVAILABILITY_PURPOSES,
  type AvailabilityPurpose,
} from '../../reservations/dto/get-availability-calendar.dto';

const TREATMENT_IDS_HINT =
  'treatmentIds es obligatorio: de 1 a 5 ids de servicio (treatmentId de listar_tratamientos o de reservas_proximas) separados por coma. Nunca el reservationId de una cita.';

/**
 * Disponibilidad para el bot. Igual que la consulta pública, pero al reagendar
 * se puede indicar la cita (`reservationId`) en lugar de los servicios: el
 * servidor deduce el servicio de esa cita, así el bot no tiene que cruzar ids
 * entre herramientas (y equivocarse de id).
 */
export class ConduitAvailabilityCalendarDto {
  @ValidateIf((o: ConduitAvailabilityCalendarDto) => !o.reservationId)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @ArrayMinSize(1, { message: TREATMENT_IDS_HINT })
  @ArrayMaxSize(5, { message: TREATMENT_IDS_HINT })
  @IsUUID('4', { each: true, message: TREATMENT_IDS_HINT })
  treatmentIds?: string[];

  /** Cita de la clienta que se va a mover; reemplaza a `treatmentIds`. */
  @IsOptional()
  @IsUUID('4')
  reservationId?: string;

  @IsCalendarDate()
  from!: string;

  @IsCalendarDate()
  to!: string;

  @IsOptional()
  @IsIn(AVAILABILITY_PURPOSES)
  purpose?: AvailabilityPurpose;
}
