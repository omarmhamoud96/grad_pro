
import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';

import { UsersService } from '../users/users.service.js';
import { SecurityService } from '../../common/security/security.service.js';
import { EmailService } from '../email/email.service.js';
import { EmailOtpService } from '../email-otp/email-otp.service.js';
import { OtpPurpose } from '../email-otp/schemas/email-otp.schema.js';

import { SignupDto } from './dto/signup.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { VerifyRegistrationOtpDto } from './dto/verify-registration-otp.dto.js';
import { VerifyLoginOtpDto } from './dto/verify-login-otp.dto.js';
import { ResendOtpDto } from './dto/resend-otp.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly securityService: SecurityService,
    private readonly emailService: EmailService,
    private readonly emailOtpService: EmailOtpService,
    private readonly jwtService: JwtService,
  ) {}

  async signup(signupDto: SignupDto) {
    const fullName = signupDto.fullName.trim();
    const nationalId = signupDto.nationalId.trim();
    const email = signupDto.email.trim().toLowerCase();
    const phoneNumber = signupDto.phoneNumber.trim();
    const password = signupDto.password;

    const emailExists = await this.usersService.findByEmail(email);

    if (emailExists) {
      throw new ConflictException('Email is already registered');
    }

    const nationalIdLookupHash =
      this.securityService.createLookupHash(
        nationalId,
        'national-id',
      );

    const nationalIdExists =
      await this.usersService.findByNationalIdLookupHash(
        nationalIdLookupHash,
      );

    if (nationalIdExists) {
      throw new ConflictException(
        'National ID is already registered',
      );
    }

    const nationalIdEncrypted =
      this.securityService.encryptNationalId(nationalId);

    const hashedPassword =
      await this.securityService.hashPassword(password);

    const user = await this.usersService.createUser({
      fullName,
      email,
      phoneNumber,
      nationalIdLookupHash,
      nationalIdEncrypted,
      password: hashedPassword,
    });

    const { otp } = await this.emailOtpService.createOtp(
      user._id.toString(),
      OtpPurpose.REGISTRATION,
    );

    await this.emailService.sendOtpEmail(
      email,
      otp,
      'registration',
    );

    return {
      message:
        'Account created successfully. Verification code sent to your email.',
      userId: user._id.toString(),
      status: user.status,
      isEmailVerified: user.isEmailVerified,
    };
  }

  async verifyRegistrationOtp(
    verifyOtpDto: VerifyRegistrationOtpDto,
  ) {
    const { userId, otp } = verifyOtpDto;

    const isOtpValid = await this.emailOtpService.verifyOtp(
      userId,
      OtpPurpose.REGISTRATION,
      otp,
    );

    if (!isOtpValid) {
      throw new ConflictException(
        'Invalid or expired verification code',
      );
    }

    const isUserVerified =
      await this.usersService.verifyUserEmail(userId);

    if (!isUserVerified) {
      throw new ConflictException(
        'Unable to verify user account',
      );
    }

    return {
      message:
        'Email verified successfully. Your account is now active.',
      userId,
      status: 'active',
      isEmailVerified: true,
    };
  }

  async login(loginDto: LoginDto) {
    const nationalId = loginDto.nationalId.trim();

    const nationalIdLookupHash =
      this.securityService.createLookupHash(
        nationalId,
        'national-id',
      );

    const user =
      await this.usersService.findByNationalIdLookupHash(
        nationalIdLookupHash,
      );

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid =
      await this.securityService.comparePassword(
        loginDto.password,
        user.password,
      );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (
      user.status !== 'active' ||
      !user.isEmailVerified
    ) {
      throw new ConflictException(
        'Account is not active or email is not verified',
      );
    }

    const { otp } = await this.emailOtpService.createOtp(
      user._id.toString(),
      OtpPurpose.LOGIN,
    );

    await this.emailService.sendOtpEmail(
      user.email,
      otp,
      'login',
    );

    return {
      message: 'Login verification code sent to your email.',
      userId: user._id.toString(),
      status: 'pending_verification',
    };
  }

  async verifyLoginOtp(
    verifyOtpDto: VerifyLoginOtpDto,
  ) {
    const { userId, otp } = verifyOtpDto;

    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException(
        'Invalid verification request',
      );
    }

    if (
      user.status !== 'active' ||
      !user.isEmailVerified
    ) {
      throw new ConflictException(
        'Account is not active or verified',
      );
    }

    const isOtpValid = await this.emailOtpService.verifyOtp(
      userId,
      OtpPurpose.LOGIN,
      otp,
    );

    if (!isOtpValid) {
      throw new UnauthorizedException(
        'Invalid or expired verification code',
      );
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user._id.toString(),
      tokenType: 'access',
    });

    return {
      message: 'Login successful',
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        email: user.email,
      },
    };
  }

  // Get the authenticated user's profile
  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);

    if (
      !user ||
      user.status !== 'active' ||
      !user.isEmailVerified
    ) {
      throw new UnauthorizedException(
        'User account is not available',
      );
    }

    return {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      phoneNumber: user.phoneNumber,
    };
  }

  // Resend registration or login OTP
  async resendOtp(resendOtpDto: ResendOtpDto) {
    const { userId, purpose } = resendOtpDto;

    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException(
        'Invalid verification request',
      );
    }

    if (purpose === OtpPurpose.REGISTRATION) {
      if (
        user.status !== 'pending' ||
        user.isEmailVerified
      ) {
        throw new ConflictException(
          'Account does not require registration verification',
        );
      }
    } else if (purpose === OtpPurpose.LOGIN) {
      if (
        user.status !== 'active' ||
        !user.isEmailVerified
      ) {
        throw new ConflictException(
          'Account is not active or verified',
        );
      }
    }

    // Enforce 60-second cooldown for resend requests
    const { otp } = await this.emailOtpService.createOtp(
      userId,
      purpose,
      true,
    );

    await this.emailService.sendOtpEmail(
      user.email,
      otp,
      purpose,
    );

    return {
      message: 'A new verification code has been sent to your email.',
      userId,
      purpose,
      expiresInMinutes: 5,
      resendCooldownSeconds: 60,
    };
  }
}
