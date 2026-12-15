import pino, { type Logger } from 'pino';

/**
 * Redacts all sensitive fields (passwords, tokens, emails, raw GPS trails/points/coords)
 * to comply with Rule 5: "Never log raw GPS trails, passwords, tokens or emails."
 */
export const LOG_REDACTION_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.passwordHash',
  '*.password_hash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.secret',
  '*.email',
  '*.points',
  '*.route',
  '*.location',
  '*.coordinates',
  '*.lat',
  '*.lng',
  'email',
  'password',
  'token',
  'points',
  'route',
  'location',
];

export function createPinoOptions(level = 'info') {
  return {
    level,
    redact: {
      paths: LOG_REDACTION_PATHS,
      censor: '[REDACTED]',
    },
    serializers: {
      req(req: { method?: string; url?: string; id?: string }) {
        return {
          method: req.method,
          url: req.url?.split('?')[0],
          requestId: req.id,
        };
      },
      res(res: { statusCode?: number }) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  };
}

export function createLogger(level = 'info'): Logger {
  return pino(createPinoOptions(level));
}
