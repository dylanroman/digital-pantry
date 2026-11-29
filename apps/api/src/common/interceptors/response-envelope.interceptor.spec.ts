import { CallHandler, ExecutionContext } from "@nestjs/common";
import { lastValueFrom, of } from "rxjs";

import { Paginated } from "../dto/pagination.dto.js";
import { ResponseEnvelopeInterceptor } from "./response-envelope.interceptor.js";

const run = (body: unknown) =>
  lastValueFrom(
    new ResponseEnvelopeInterceptor().intercept(
      {} as ExecutionContext,
      {
        handle: () => of(body),
      } as CallHandler,
    ),
  );

describe("ResponseEnvelopeInterceptor", () => {
  it("wraps plain bodies", async () => {
    await expect(run({ a: 1 })).resolves.toEqual({
      success: true,
      data: { a: 1 },
    });
  });

  it("wraps paginated results with meta", async () => {
    const page = Paginated.of([1, 2], 5, { page: 1, pageSize: 2 });
    await expect(run(page)).resolves.toEqual({
      success: true,
      data: [1, 2],
      meta: { page: 1, pageSize: 2, totalItems: 5, totalPages: 3 },
    });
  });

  it("leaves empty (204) responses empty", async () => {
    await expect(run(undefined)).resolves.toBeUndefined();
  });
});
