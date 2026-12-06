import type { Context, Next } from 'hono';
import jwt from 'jsonwebtoken';
import { getCookie } from 'hono/cookie';
import type { DatabaseClient } from '../../../packages/db/src/client';
import { roleWeights, type Role } from '../../../packages/shared/src/index';
export function createAuth(db: DatabaseClient, secret: string) {
  const checkRole = (requiredRole?: Role) => async (c: Context, next: Next) => {
    let user: {
      id: number | null;
      role: Role;
      real_name: string;
      username: string | null;
      nickname: string;
      session_id?: string;
      auth_source?: 'local' | 'sso';
    } = {
      id: null,
      role: 'guest',
      real_name: '',
      username: null,
      nickname: '',
    };
    const header = c.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : getCookie(c, 'sytime_session');
    if (token) {
      try {
        const payload = jwt.verify(token, secret, {
          algorithms: ['HS256'],
          issuer: 'sytime',
          audience: 'sytime-web',
        }) as jwt.JwtPayload;
        const account = db.$client
          .prepare(
            `SELECT u.id,u.real_name,u.username,u.nickname,u.role,u.status,u.session_version,u.sso_subject FROM users u JOIN account_sessions s ON s.user_id=u.id WHERE s.id=? AND s.expires_at>unixepoch() AND s.version=u.session_version`,
          )
          .get(payload.sid) as
          | {
              id: number;
              real_name: string | null;
              username: string | null;
              nickname: string | null;
              role: Role;
              status: string;
              session_version: number;
              sso_subject: string | null;
            }
          | undefined;
        if (
          account?.status === 'active' &&
          account.id === payload.id &&
          Object.hasOwn(roleWeights, account.role) &&
          account.role !== 'guest'
        )
          user = {
            id: account.id,
            role: account.role,
            real_name: account.real_name || '',
            username: account.username || null,
            nickname: account.nickname || '',
            session_id: payload.sid,
            auth_source: account.sso_subject ? 'sso' : 'local',
          };
      } catch {
        /* Invalid, expired, or revoked sessions are anonymous. */
      }
    }
    c.set('user', user);
    if (requiredRole && user.id === null) return c.json({ error: 'login required' }, 401);
    if (requiredRole && roleWeights[user.role] < roleWeights[requiredRole])
      return c.json({ error: 'forbidden' }, 403);
    return next();
  };
  const requireLogin = checkRole('user');
  return { checkRole, requireLogin };
}
