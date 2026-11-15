import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from "@nestjs/common";

/** A barcode path parameter: 6-14 digits (UPC-E up to GTIN-14). */
@Injectable()
export class BarcodePipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    if (typeof value === "string" && /^\d{6,14}$/.test(value)) return value;
    const field = metadata.data ?? "code";
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: [{ field, messages: [`${field} must be 6-14 digits`] }],
    });
  }
}
