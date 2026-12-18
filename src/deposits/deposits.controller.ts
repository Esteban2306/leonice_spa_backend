import {
  Body,
  Controller,
  Get,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { SkipCsrf } from '../auth/decorators/skip-csrf.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApproveDepositDto } from './dto/approve-deposit.dto';
import { RejectDepositDto } from './dto/reject-deposit.dto';
import { SubmitDepositProofOrchestrator } from './orchestrator/submit-deposit-proof.orchestrator';
import { ApproveDepositOrchestrator } from './orchestrator/approve-deposit.orchestrator';
import { RejectDepositOrchestrator } from './orchestrator/reject-deposit.orchestrator';
import { DepositsRepository } from './repositories/deposits.repositories';
import { ManualDepositVerificationStrategy } from './strategies/manual-deposit-verification.strategy';
import { CloudinaryService } from 'src/infrastructure/cloudinary/cloudinary.service';
import { PhoneAttemptsInterceptor } from '../reservations/interceptors/phone-attempts.interceptor';
import { SubmitDepositProofDto } from './dto/submit-deposit-proof.dto';

const IMAGE_UPLOAD_OPTIONS = {
  storage: memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
};

function imageFileValidationPipe() {
  return new ParseFilePipe({
    validators: [
      new MaxFileSizeValidator({ maxSize: 8 * 1024 * 1024 }),
      new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp)$/ }),
    ],
  });
}

@Controller({ path: 'reservations/:id/deposits', version: '1' })
export class DepositsController {
  constructor(
    private readonly submitOrchestrator: SubmitDepositProofOrchestrator,
    private readonly approveOrchestrator: ApproveDepositOrchestrator,
    private readonly rejectOrchestrator: RejectDepositOrchestrator,
    private readonly depositsRepository: DepositsRepository,
    private readonly manualStrategy: ManualDepositVerificationStrategy,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @Get()
  findAllByReservationId(@Param('id', ParseUUIDPipe) reservationId: string) {
    return this.depositsRepository.findAllByReservationId(reservationId);
  }

  @Public()
  @SkipCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    PhoneAttemptsInterceptor,
    FileInterceptor('image', IMAGE_UPLOAD_OPTIONS),
  )
  @Post()
  submitProof(
    @Param('id', ParseUUIDPipe) reservationId: string,
    @Body() dto: SubmitDepositProofDto,
    @UploadedFile(imageFileValidationPipe()) file: Express.Multer.File,
  ) {
    return this.submitOrchestrator.execute({
      strategy: this.manualStrategy,
      reservationId,
      phone: dto.phone,
      fileBuffer: file.buffer,
    });
  }

  @Patch('approve')
  approve(
    @Param('id', ParseUUIDPipe) reservationId: string,
    @Body() dto: ApproveDepositDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.approveOrchestrator.execute({
      reservationId,
      adminUserId: user.id,
      coverage: dto.coverage,
      amount: dto.amount,
      scope: dto.scope,
      force: dto.force,
    });
  }

  @Patch('reject')
  reject(
    @Param('id', ParseUUIDPipe) reservationId: string,
    @Body() dto: RejectDepositDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.rejectOrchestrator.execute(reservationId, user.id, dto.reason);
  }
}
