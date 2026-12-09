import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { User, UserDocument } from './schemas/user.schema.js';

type CreateUserData = Pick<
  User,
  | 'fullName'
  | 'email'
  | 'phoneNumber'
  | 'nationalIdLookupHash'
  | 'nationalIdEncrypted'
  | 'password'
>;

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async findByNationalIdLookupHash(
    nationalIdLookupHash: string,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ nationalIdLookupHash })
      .select('+nationalIdLookupHash +password')
      .exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    const normalizedEmail = email.trim().toLowerCase();

    return this.userModel
      .findOne({ email: normalizedEmail })
      .exec();
  }

  async findById(userId: string): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }

    return this.userModel
      .findById(userId)
      .exec();
  }

  async createUser(data: CreateUserData): Promise<UserDocument> {
    const normalizedData = {
      ...data,
      email: data.email.trim().toLowerCase(),
    };

    const user = new this.userModel(normalizedData);

    return user.save();
  }

  // Activate user account after successful email verification
  async verifyUserEmail(userId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(userId)) {
      return false;
    }

    const user = await this.userModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(userId),
          status: 'pending',
          isEmailVerified: false,
        },
        {
          $set: {
            isEmailVerified: true,
            status: 'active',
          },
        },
        {
          new: true,
        },
      )
      .exec();

    return user !== null;
  }
}