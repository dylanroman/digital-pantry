import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";

export const MAX_PAGE_SIZE = 100;

export class PaginationQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    default: 1,
    description: "1-based page number",
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: 20,
    description: "Items per page",
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = 20;
}

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export class SortOrderQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SORT_ORDERS, default: "asc" })
  @IsOptional()
  @IsIn(SORT_ORDERS)
  sortOrder: SortOrder = "asc";
}

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalItems: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

/**
 * Returned by services for list endpoints. The response interceptor turns it
 * into `{ success: true, data: items, meta }`.
 */
export class Paginated<T> {
  constructor(
    readonly items: T[],
    readonly meta: PaginationMetaDto,
  ) {}

  static of<T>(
    items: T[],
    totalItems: number,
    { page, pageSize }: PaginationQueryDto,
  ): Paginated<T> {
    return new Paginated(items, {
      page,
      pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / pageSize),
    });
  }
}

/** Prisma skip/take for a pagination query. */
export function toSkipTake({ page, pageSize }: PaginationQueryDto): {
  skip: number;
  take: number;
} {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
