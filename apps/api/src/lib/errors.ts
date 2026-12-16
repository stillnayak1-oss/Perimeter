import { ErrorCodes, type ErrorCode, type ProblemDetails } from '@perimeter/shared';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly title: string;
  readonly errors?: Array<{ field: string; message: string }>;

  constructor(opts: {
    status: number;
    code: ErrorCode;
    title: string;
    detail: string;
    errors?: Array<{ field: string; message: string }>;
  }) {
    super(opts.detail);
    this.name = 'AppError';
    this.status = opts.status;
    this.code = opts.code;
    this.title = opts.title;
    this.errors = opts.errors;
  }

  toProblemDetails(request: FastifyRequest): ProblemDetails {
    return {
      type: `https://perimeter.game/errors/${this.code}`,
      title: this.title,
      status: this.status,
      detail: this.message,
      instance: request.url.split('?')[0],
      code: this.code,
      requestId: request.id,
      ...(this.errors ? { errors: this.errors } : {}),
    };
  }
}

export function registerErrorHandler(app: {
  setErrorHandler: (
    handler: (error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) => void,
  ) => void;
}) {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const problem = error.toProblemDetails(request);
      return reply.status(error.status).type('application/problem+json').send(problem);
    }

    if (error instanceof ZodError) {
      const issueSummary = error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');
      const problem: ProblemDetails = {
        type: `https://perimeter.game/errors/${ErrorCodes.VALIDATION_ERROR}`,
        title: 'Validation Failed',
        status: 400,
        detail: issueSummary ? `Validation failed: ${issueSummary}` : 'Request validation failed',
        instance: request.url.split('?')[0],
        code: ErrorCodes.VALIDATION_ERROR,
        requestId: request.id,
        errors: error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
        })),
      };
      return reply.status(400).type('application/problem+json').send(problem);
    }

    const fastifyErr = error as FastifyError;
    if (fastifyErr.validation) {
      const problem: ProblemDetails = {
        type: `https://perimeter.game/errors/${ErrorCodes.VALIDATION_ERROR}`,
        title: 'Validation Failed',
        status: 400,
        detail: fastifyErr.message,
        instance: request.url.split('?')[0],
        code: ErrorCodes.VALIDATION_ERROR,
        requestId: request.id,
      };
      return reply.status(400).type('application/problem+json').send(problem);
    }

    if (fastifyErr.statusCode === 429) {
      const problem: ProblemDetails = {
        type: `https://perimeter.game/errors/${ErrorCodes.RATE_LIMITED}`,
        title: 'Too Many Requests',
        status: 429,
        detail: 'Rate limit exceeded. Please wait before retrying.',
        instance: request.url.split('?')[0],
        code: ErrorCodes.RATE_LIMITED,
        requestId: request.id,
      };
      return reply.status(429).type('application/problem+json').send(problem);
    }

    request.log.error({ err: error }, 'Unhandled server error');
    const problem: ProblemDetails = {
      type: `https://perimeter.game/errors/${ErrorCodes.INTERNAL_ERROR}`,
      title: 'Internal Server Error',
      status: 500,
      detail: 'An unexpected error occurred.',
      instance: request.url.split('?')[0],
      code: ErrorCodes.INTERNAL_ERROR,
      requestId: request.id,
    };
    return reply.status(500).type('application/problem+json').send(problem);
  });
}
