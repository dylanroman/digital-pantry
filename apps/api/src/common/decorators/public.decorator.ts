import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "isPublic";

/** Marks a route as reachable without a bearer token. Every other route requires one. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
