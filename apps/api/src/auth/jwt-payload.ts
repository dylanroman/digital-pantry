/** Claims inside the access token. `iss`, `aud`, `iat`, `exp` are added by @nestjs/jwt. */
export interface AccessTokenPayload {
  sub: string;
}
