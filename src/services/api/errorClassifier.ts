import axios from 'axios';

export type AppErrorCategory =
  | 'NETWORK_ERROR'
  | 'REQUEST_TIMEOUT'
  | 'SERVER_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'NOT_FOUND_ERROR'
  | 'CONFLICT_ERROR'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMIT_ERROR'
  | 'PERMISSION_ERROR'
  | 'CANCELLED_REQUEST'
  | 'WEBSOCKET_ERROR'
  | 'UNKNOWN_ERROR';

export interface ClassifiedError {
  category: AppErrorCategory;
  code: string;
  message: string;
  userMessage: string;
  status?: number | undefined;
  requestId?: string | undefined;
  isRetryable: boolean;
  retryAfterSeconds?: number | undefined;
  originalError: any;
}

const INTERNAL_LEAK_RE =
  /(SELECT\s+|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|syntax error at|relation\s+"|column\s+"|violates\s+[\w\s]+constraint|ECONNREFUSED|ENOTFOUND|stack trace|\bat\s+\S+\s+\(|pg_|psycopg|prisma|sequelize|node_modules|\.ts:\d+|\.js:\d+)/i;

/**
 * Prevents raw SQL errors, stack traces, internal service hostnames, or framework internals
 * from ever reaching a user-facing message.
 */
export function sanitizeUserMessage(rawMessage: unknown, fallback: string): string {
  if (typeof rawMessage !== 'string') return fallback;
  const trimmed = rawMessage.trim();
  if (!trimmed || trimmed.length > 260) return fallback;
  if (INTERNAL_LEAK_RE.test(trimmed)) return fallback;
  if (/^Request failed with status code \d+$/i.test(trimmed)) return fallback;
  return trimmed;
}

/**
 * Parses numeric seconds OR HTTP-date values from a `Retry-After` response header.
 */
export function parseRetryAfterSeconds(headerValue: unknown): number | undefined {
  if (headerValue === undefined || headerValue === null || headerValue === '') return undefined;
  const raw = String(headerValue).trim();
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.min(numeric, 300);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return Math.min(Math.max(diffSec, 1), 300);
  }
  return undefined;
}

/**
 * Extracts a request correlation ID from response headers or API error body.
 */
export function extractRequestId(error: any): string | undefined {
  const headerVal =
    error?.response?.headers?.['x-request-id'] ??
    error?.response?.headers?.['X-Request-ID'] ??
    error?.response?.headers?.['x-correlation-id'];
  const bodyVal =
    error?.response?.data?.requestId ??
    error?.response?.data?.request_id ??
    error?.response?.data?.error?.requestId ??
    error?.response?.data?.error?.request_id;
  const candidate = headerVal ?? bodyVal ?? error?.requestId;
  if (typeof candidate === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(candidate)) {
    return candidate;
  }
  return undefined;
}

/**
 * Returns true only for HTTP methods safe to retry without risk of duplicate side effects.
 */
export function isIdempotentHttpMethod(method: unknown): boolean {
  const m = String(method || '').toUpperCase();
  return m === 'GET' || m === 'HEAD' || m === 'OPTIONS' || m === 'PUT' || m === 'DELETE';
}

/**
 * Checks if an error is an intentional cancellation from AbortController,
 * axios CancelToken, or React Query unmount.
 */
export function isCancelledError(error: any): boolean {
  return Boolean(
    axios.isCancel(error) ||
      error?.code === 'ERR_CANCELED' ||
      error?.name === 'CanceledError' ||
      error?.name === 'AbortError' ||
      error?.__CANCEL__
  );
}

/**
 * Checks if an error is a network connectivity failure (offline, DNS, socket closed).
 */
export function isNetworkError(error: any): boolean {
  if (!error) return false;
  if (isCancelledError(error)) return false;

  const code = String(error.code || error.originalError?.code || '').toUpperCase();
  const message = String(error.message || '').toLowerCase();

  return Boolean(
    code === 'ERR_NETWORK' ||
      code === 'ENOTFOUND' ||
      code === 'ECONNREFUSED' ||
      code === 'EHOSTUNREACH' ||
      code === 'NETWORK_ERROR' ||
      message === 'network error' ||
      (!error.response && message.includes('network')) ||
      (!error.response && message.includes('failed to fetch'))
  );
}

/**
 * Checks if an error is a timeout.
 */
export function isTimeoutError(error: any): boolean {
  if (!error) return false;
  if (isCancelledError(error)) return false;

  const code = String(error.code || error.originalError?.code || '').toUpperCase();
  const message = String(error.message || '').toLowerCase();

  return Boolean(
    code === 'ECONNABORTED' ||
      code === 'TIMEOUT' ||
      code === 'ETIMEDOUT' ||
      code === 'REQUEST_TIMEOUT' ||
      message.includes('timeout')
  );
}

/**
 * Centralized error classifier for TaskLync Customer mobile application.
 *
 * Rules:
 * 1. Never leaks raw stack traces, SQL errors, or internal framework errors to userMessage.
 * 2. Distinguishes 400, 401, 403, 404, 408, 409, 422, 429, 500, 502, 503, 504 explicitly.
 * 3. Preserves requestId correlation ID for support and observability.
 * 4. Marks only truly transient errors as retryable.
 */
export function classifyError(error: any): ClassifiedError {
  if (isCancelledError(error)) {
    return {
      category: 'CANCELLED_REQUEST',
      code: 'CANCELLED',
      message: 'Request was cancelled',
      userMessage: '',
      isRetryable: false,
      originalError: error,
    };
  }

  const status = typeof error?.response?.status === 'number'
    ? error.response.status
    : typeof error?.status === 'number'
    ? error.status
    : undefined;

  const rawData = error?.response?.data?.error || error?.response?.data || {};
  const rawCode = String(rawData.code || error?.code || '').toUpperCase();
  const rawMessage = String(rawData.message || error?.message || '');
  const requestId = extractRequestId(error);

  const retryAfterSeconds = parseRetryAfterSeconds(
    error?.response?.headers?.['retry-after'] ?? error?.response?.headers?.['Retry-After']
  );

  // 1. Network Disconnection
  if (isNetworkError(error)) {
    return {
      category: 'NETWORK_ERROR',
      code: 'NETWORK_ERROR',
      message: rawMessage || 'Network connectivity error',
      userMessage: 'Your internet connection is unavailable. Please check your connection and try again.',
      status,
      requestId,
      isRetryable: true,
      originalError: error,
    };
  }

  // 2. Request Timeout
  if (isTimeoutError(error) || status === 408) {
    return {
      category: 'REQUEST_TIMEOUT',
      code: status === 408 ? 'REQUEST_TIMEOUT' : rawCode || 'REQUEST_TIMEOUT',
      message: rawMessage || 'Request timed out',
      userMessage: 'The request took too long. Please check your connection and try again.',
      status,
      requestId,
      isRetryable: true,
      originalError: error,
    };
  }

  // 3. HTTP Status Based Classification
  if (status !== undefined) {
    if (status === 401) {
      return {
        category: 'AUTHENTICATION_ERROR',
        code: rawCode || 'UNAUTHORIZED',
        message: rawMessage || 'Authentication required or session expired',
        userMessage: 'Your session has expired. Please log in again.',
        status: 401,
        requestId,
        isRetryable: false,
        originalError: error,
      };
    }

    if (status === 403) {
      return {
        category: 'AUTHORIZATION_ERROR',
        code: rawCode || 'FORBIDDEN',
        message: rawMessage || 'Access forbidden',
        userMessage: sanitizeUserMessage(rawMessage, "You don't have permission to perform this action."),
        status: 403,
        requestId,
        isRetryable: false,
        originalError: error,
      };
    }

    if (status === 404) {
      return {
        category: 'NOT_FOUND_ERROR',
        code: rawCode || 'NOT_FOUND',
        message: rawMessage || 'Resource not found',
        userMessage: sanitizeUserMessage(rawMessage, 'The requested item could not be found.'),
        status: 404,
        requestId,
        isRetryable: false,
        originalError: error,
      };
    }

    if (status === 409) {
      return {
        category: 'CONFLICT_ERROR',
        code: rawCode || 'CONFLICT',
        message: rawMessage || 'Request conflict',
        userMessage: sanitizeUserMessage(rawMessage, 'This action conflicts with an existing update. Please refresh and try again.'),
        status: 409,
        requestId,
        isRetryable: false,
        originalError: error,
      };
    }

    if (status === 429) {
      return {
        category: 'RATE_LIMIT_ERROR',
        code: rawCode || 'RATE_LIMITED',
        message: rawMessage || 'Too many requests',
        userMessage: 'Too many requests. Please wait a moment and try again.',
        status: 429,
        requestId,
        isRetryable: true,
        retryAfterSeconds: retryAfterSeconds ?? 5,
        originalError: error,
      };
    }

    if (status === 400 || status === 422) {
      return {
        category: 'VALIDATION_ERROR',
        code: rawCode || (status === 422 ? 'UNPROCESSABLE_ENTITY' : 'VALIDATION_ERROR'),
        message: rawMessage || 'Invalid request parameters',
        userMessage: sanitizeUserMessage(rawMessage, 'Please check your details and try again.'),
        status,
        requestId,
        isRetryable: false,
        originalError: error,
      };
    }

    if (status >= 500 && status <= 599) {
      let code = 'SERVER_ERROR';
      if (status === 502) code = 'BAD_GATEWAY';
      else if (status === 503) code = 'SERVICE_UNAVAILABLE';
      else if (status === 504) code = 'GATEWAY_TIMEOUT';

      return {
        category: 'SERVER_ERROR',
        code: rawCode || code,
        message: rawMessage || `Server error (${status})`,
        userMessage: "We're having trouble connecting. Please try again in a moment.",
        status,
        requestId,
        isRetryable: true,
        originalError: error,
      };
    }
  }

  return {
    category: 'UNKNOWN_ERROR',
    code: rawCode || 'UNKNOWN_ERROR',
    message: rawMessage || 'An unexpected error occurred',
    userMessage: 'Something went wrong. Please try again.',
    status,
    requestId,
    isRetryable: false,
    originalError: error,
  };
}
