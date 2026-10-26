import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class ErrorDetailDto {
  @ApiProperty({ example: "email" })
  field: string;

  @ApiProperty({ example: ["email must be an email"], type: [String] })
  messages: string[];
}

export class ErrorBodyDto {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: "VALIDATION_ERROR" })
  code: string;

  @ApiProperty({ example: "Request validation failed" })
  message: string;

  @ApiPropertyOptional({ type: [ErrorDetailDto] })
  details?: ErrorDetailDto[];

  @ApiProperty({ example: "/auth/register" })
  path: string;

  @ApiProperty({ example: "2026-10-25T12:00:00.000Z" })
  timestamp: string;

  @ApiProperty({ example: "5b0c7f0e-3f7e-4bb1-9d55-0b7a3c1e2f10" })
  requestId: string;
}

export class ErrorResponseDto {
  @ApiProperty({ example: false })
  success: false;

  @ApiProperty({ type: ErrorBodyDto })
  error: ErrorBodyDto;
}
