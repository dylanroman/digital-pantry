import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { PrismaErrorCode, isPrismaError } from "../prisma/prisma-errors.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { UpdateUserDto } from "./dto/update-user.dto.js";
import { toUserProfileDto, UserProfileDto } from "./dto/user-profile.dto.js";

const PROFILE_SELECT = {
  userId: true,
  firstName: true,
  lastName: true,
  createdAt: true,
  auth: { select: { email: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Profile of the authenticated user. Users can only ever read their own profile. */
  async getProfile(userId: string): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException("User not found");
    return toUserProfileDto(user);
  }

  async updateProfile(
    userId: string,
    dto: UpdateUserDto,
  ): Promise<UserProfileDto> {
    if (dto.firstName === undefined && dto.lastName === undefined) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: [
          {
            field: "body",
            messages: ["Provide at least one of firstName or lastName"],
          },
        ],
      });
    }
    try {
      const user = await this.prisma.user.update({
        where: { userId },
        data: { firstName: dto.firstName, lastName: dto.lastName },
        select: PROFILE_SELECT,
      });
      return toUserProfileDto(user);
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.RecordNotFound)) {
        throw new NotFoundException("User not found");
      }
      throw error;
    }
  }
}
