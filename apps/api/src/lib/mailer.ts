import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  constructor(private readonly logger?: Pick<Logger, 'info'>) {}

  async send(message: EmailMessage): Promise<void> {
    // Rule 5: Never log email addresses or tokens
    this.logger?.info(
      { subject: message.subject, provider: 'console' },
      'Transactional email dispatched',
    );
  }
}

export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly fromAddress: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend email delivery failed with status ${res.status}`);
    }
  }
}

export function createMailer(env: AppEnv, logger?: Pick<Logger, 'info'>): Mailer {
  if (env.MAILER_PROVIDER === 'resend' && env.RESEND_API_KEY) {
    return new ResendMailer(env.RESEND_API_KEY, env.MAILER_FROM);
  }
  return new ConsoleMailer(logger);
}
