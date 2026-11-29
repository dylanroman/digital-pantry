import {
  Controller,
  Get,
  HttpStatus,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiOperation, ApiProperty, ApiTags } from "@nestjs/swagger";

import { Public } from "../common/decorators/public.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from "../common/swagger/api-responses.decorator.js";
import { PrismaService } from "../prisma/prisma.service.js";

export class HealthDto {
  @ApiProperty({ example: "ok" })
  status: "ok";

  @ApiProperty({ example: "up" })
  database: "up";

  @ApiProperty({ example: 123.4 })
  uptimeSeconds: number;

  @ApiProperty({ format: "date-time" })
  timestamp: string;
}

@ApiTags("Health")
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Liveness + database connectivity check" })
  @ApiEnvelopeResponse(HealthDto)
  @ApiErrorResponses(HttpStatus.SERVICE_UNAVAILABLE)
  async check(): Promise<HealthDto> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Database is unreachable",
      });
    }
    return {
      status: "ok",
      database: "up",
      uptimeSeconds: Math.round(process.uptime() * 10) / 10,
      timestamp: new Date().toISOString(),
    };
  }
}
