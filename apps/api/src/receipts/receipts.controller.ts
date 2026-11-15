import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";

import type { AuthenticatedUser } from "../common/decorators/current-user.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from "../common/swagger/api-responses.decorator";
import { MatchReceiptDto, ReceiptLineMatchDto } from "./dto/receipt-match.dto";
import { ReceiptsService } from "./receipts.service";

/** Each request matches up to 80 lines, so it's limited per client. */
export const RECEIPT_MATCH_RATE_LIMIT = { limit: 20, ttl: 60_000 };

@ApiTags("Receipts")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("receipts")
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Post("match")
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: RECEIPT_MATCH_RATE_LIMIT })
  @ApiOperation({
    summary:
      "Suggest foods for receipt lines (read on the device, e.g. with OCR). Confirm them with POST /pantries/:pantryId/foods/bulk.",
  })
  @ApiEnvelopeResponse(ReceiptLineMatchDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.TOO_MANY_REQUESTS)
  match(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MatchReceiptDto,
  ): Promise<ReceiptLineMatchDto[]> {
    return this.receipts.match(user.userId, dto.lines);
  }
}
