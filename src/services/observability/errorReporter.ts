import { Platform } from 'react-native';
import Constants from 'expo-constants';

export interface ErrorReportPayload {
  category: string;
  code: string;
  requestId?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
  context?: Record<string, unknown> | undefined;
}

export interface RecordedErrorEvent {
  timestamp: string;
  platform: string;
  appVersion: string;
  category: string;
  code: string;
  requestId?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
  context?: Record<string, unknown> | undefined;
}

const SENSITIVE_KEY_RE =
  /(password|passwd|otp|pin|token|authorization|auth|cookie|secret|cvv|card|phone|email|cnic|message_text|chat|content|body)/i;

const MAX_BUFFER_SIZE = 50;
const recentEvents: RecordedErrorEvent[] = [];

/**
 * Recursively redacts secrets, tokens, OTP codes, passwords, personal contact details,
 * and private chat content before logging or forwarding to an observability backend.
 */
export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Redact Bearer JWTs if accidentally embedded in a string
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]');
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => redactSensitiveData(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveData(val, depth + 1);
    }
  }
  return out;
}

function getAppVersion(): string {
  try {
    return String(Constants?.expoConfig?.version || '1.0.0');
  } catch {
    return '1.0.0';
  }
}

type ExternalSink = (event: RecordedErrorEvent, rawError?: unknown) => void;
let externalSink: ExternalSink | null = null;

/** Allows plugging in Sentry or another remote monitoring sink without adding coupling. */
export function setErrorReporterSink(sink: ExternalSink | null): void {
  externalSink = sink;
}

export function reportAppError(payload: ErrorReportPayload, rawError?: unknown): RecordedErrorEvent {
  const event: RecordedErrorEvent = {
    timestamp: new Date().toISOString(),
    platform: Platform.OS,
    appVersion: getAppVersion(),
    category: payload.category,
    code: payload.code,
    ...(payload.requestId ? { requestId: payload.requestId } : {}),
    ...(payload.status !== undefined ? { status: payload.status } : {}),
    ...(payload.message ? { message: String(redactSensitiveData(payload.message)) } : {}),
    ...(payload.context
      ? { context: redactSensitiveData(payload.context) as Record<string, unknown> }
      : {}),
  };

  recentEvents.push(event);
  if (recentEvents.length > MAX_BUFFER_SIZE) {
    recentEvents.shift();
  }

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn('[ErrorReporter]', event.category, event.code, event.requestId ?? '', event.message ?? '');
  }

  if (externalSink) {
    try {
      externalSink(event, rawError);
    } catch {
      // Monitoring must never break app execution.
    }
  }

  return event;
}

export function getRecentErrorEvents(): readonly RecordedErrorEvent[] {
  return recentEvents.slice();
}

export function clearRecentErrorEvents(): void {
  recentEvents.length = 0;
}
