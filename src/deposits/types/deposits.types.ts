import {
  Prisma,
  DepositCoverage,
  DepositStatus,
  DepositVerificationMethod,
} from '@prisma/client';
import { DepositVerificationStrategy } from '../strategies/deposit-verification.strategy.interface';
import { DepositVerificationData } from 'src/conduit/verification/conduit-passport.reader';
import { UploadedImage } from 'src/infrastructure/cloudinary/cloudinary.service';

export interface CreateDepositData {
  reservationId: string;
  method: DepositVerificationMethod;
  status: DepositStatus;
  coverage: DepositCoverage | null;
  imageUrl?: string;
  imageCloudinaryId?: string;
  verifiedAt?: Date;
  conduitVerificationId?: string | null;
  verificationStatus?: string | null;
  verificationData?: Prisma.InputJsonValue;
}

export interface SubmitParams {
  strategy: DepositVerificationStrategy;
  reservationId: string;
  phone: string;
  fileBuffer?: Buffer;
  coverage?: DepositCoverage;
  preUploadedImage?: UploadedImage;
  /** Verificación de la imagen hecha por Conduit; solo se guarda con el depósito. */
  verification?: DepositVerificationData;
}
