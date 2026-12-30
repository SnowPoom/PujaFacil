import type { Actor, IdentityAuthorization, IdentityAuthorize, Role } from '@pf/contracts';
import type { JWTVerifyGetKey } from 'jose';
import type { ServiceConfig } from '../config.js';

export type { Actor } from '@pf/contracts';

export interface ActorRequirements {
  active?: boolean;
  roles?: readonly Role[];
  privileged?: boolean;
}

export type SessionAuthorizer = (input: IdentityAuthorize, correlationId: string) => Promise<IdentityAuthorization | null>;

export interface ServiceClientConfig {
  service: ServiceConfig['service'];
  env: ServiceConfig['env'];
  tlsDirectory: string | null;
  environment?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

export interface SecurityConfig {
  /** Identity can verify against its own public key store and authorize against its local DB. */
  jwtKey?: JWTVerifyGetKey;
  authorize?: SessionAuthorizer;
  services?: ServiceClientConfig;
}

export const hasMfa = (actor: Pick<Actor, 'amr'>): boolean => actor.amr.includes('pwd') && actor.amr.includes('mfa');
