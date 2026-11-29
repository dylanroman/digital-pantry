import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { map, Observable } from "rxjs";

import { Paginated, PaginationMetaDto } from "../dto/pagination.dto.js";

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: PaginationMetaDto;
}

/**
 * Wraps every successful response as `{ success: true, data }`
 * (plus `meta` for paginated lists). Empty responses (204) stay empty.
 */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<SuccessEnvelope<unknown> | undefined> {
    return next.handle().pipe(
      map((body: unknown) => {
        if (body === undefined) return undefined;
        if (body instanceof Paginated) {
          return { success: true, data: body.items, meta: body.meta };
        }
        return { success: true, data: body };
      }),
    );
  }
}
