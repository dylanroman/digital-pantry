import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from "@nestjs/common";
import { isUUID } from "class-validator";

/** Validates UUID path parameters and reports them like body validation errors. */
@Injectable()
export class ParseUuidPipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    if (typeof value === "string" && isUUID(value, "all")) {
      return value.toLowerCase();
    }
    const field = metadata.data ?? "id";
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: [{ field, messages: [`${field} must be a valid UUID`] }],
    });
  }
}
