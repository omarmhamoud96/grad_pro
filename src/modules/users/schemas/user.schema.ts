
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({
  timestamps: true,
  collection: 'users',
})
export class User {
  @Prop({
    required: true,
    trim: true,
  })
  fullName: string;

  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({
    required: true,
    trim: true,
  })
  phoneNumber: string;

  @Prop({
    required: true,
    unique: true,
    select: false,
  })
  nationalIdLookupHash: string;

  @Prop({
    required: true,
    select: false,
  })
  nationalIdEncrypted: string;

  @Prop({
    required: true,
    select: false,
  })
  password: string;

  @Prop({
    default: false,
  })
  isEmailVerified: boolean;

  @Prop({
    enum: ['pending', 'active', 'suspended'],
    default: 'pending',
  })
  status: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
