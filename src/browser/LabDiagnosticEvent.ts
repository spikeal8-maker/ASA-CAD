import { createCadMutationId } from '../host/CadMutationId';

// Same fixed vocabulary as ASA Lab's /api/diagnostics/client. Neither error
// strings, URLs nor application documents belong in a diagnostic envelope.
declare const __ASA_CAD_REVISION__: string;
const revision = typeof __ASA_CAD_REVISION__ === 'string' ? __ASA_CAD_REVISION__ : 'unknown';
const codes = ['render_failed', 'window_error', 'unhandled_rejection', 'editor_start_failed',
  'editor_runtime_error', 'autosave_failed', 'request_failed', 'request_slow'] as const;
const phases = ['startup', 'runtime', 'save', 'request', 'refresh'] as const;
const operations = ['project_read', 'project_save', 'auth_me', 'other_api'] as const;
const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'OTHER'] as const;
const causes = ['http', 'network', 'timeout', 'cancelled', 'unknown'] as const;
const categories = ['technical', 'runtime', 'nonconvergent'] as const;
const kinds = ['Error','TypeError','ReferenceError','RangeError','SyntaxError','URIError','EvalError',
  'AggregateError','AbortError','SecurityError','QuotaExceededError','InvalidStateError','NetworkError','unknown'] as const;
const captures = {window:'window_error', rejection:'unhandled_rejection', editor_boundary:'render_failed'} as const;

/** ASA Lab only accepts script frames from its own /assets/ build. CAD scripts
 * live under a different mount. Keep the exception class, never the stack. */
export function exception(capture: keyof typeof captures, input: unknown) {
  let kind: typeof kinds[number] = 'unknown';
  try {
    if (input instanceof Error || input instanceof DOMException) {
      const name = input.name;
      kind = kinds.find(k => k === name) ?? 'unknown';
    }
  } catch { /* Custom errors may expose throwing accessors. */ }
  return {kind, capture, handling:capture === 'editor_boundary' ? 'boundary_fallback' : 'unhandled', frames:[]};
}

export type Diagnostic = {
  code: typeof codes[number];
  phase: typeof phases[number];
  category?: typeof categories[number];
  operation?: typeof operations[number];
  method?: typeof methods[number];
  clientAttemptId?: string;
  relatedRequestId?: string;
  durationMs?: number;
  httpStatus?: number;
  failureKind?: typeof causes[number];
  line?: number;
  column?: number;
  exception?: ReturnType<typeof exception>;
};
export type Envelope = Diagnostic & {
  module: 'three-d'; revision: string; eventId: string; instanceId: string; occurredAt: number;
  repetitionCount: number; firstOccurredAt: number; lastOccurredAt: number;
};
export const ttl = 15 * 60_000;
export const uuid = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);
export function envelope(data: Diagnostic, instanceId: string, now: number): Envelope {
  return {...data, module:'three-d', revision, instanceId, eventId:createCadMutationId(),
    occurredAt: now, repetitionCount: 1, firstOccurredAt: now, lastOccurredAt: now};
}
export function methodOf(method: string) {
  return methods.find(item => item === method.toUpperCase()) ?? 'OTHER';
}
export function fingerprint(e: Diagnostic) {
  return JSON.stringify([e.code,e.phase,e.category,e.operation,e.method,e.failureKind,e.httpStatus,e.line,e.column,
    e.exception?.kind,e.exception?.capture]);
}
function integer(n: unknown, min: number, max: number) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
}

// Reject unknown fields and malformed values, including restored sessionStorage.
const oneOf = (options: readonly string[]) => (v: unknown) => typeof v === 'string' && options.includes(v);
const rules: Record<keyof Envelope, (value: unknown) => boolean> = {
  exception: value => {
    const e = value as ReturnType<typeof exception>;
    return !!e && typeof e === 'object' && !Array.isArray(e) && Object.keys(e).length === 4 &&
      kinds.includes(e.kind) && typeof e.capture === 'string' && Object.hasOwn(captures,e.capture) &&
      e.handling === (e.capture === 'editor_boundary' ? 'boundary_fallback' : 'unhandled') &&
      Array.isArray(e.frames) && e.frames.length === 0;
  },
  code: oneOf(codes), phase: oneOf(phases), category: oneOf(categories),
  operation: oneOf(operations), method: oneOf(methods), failureKind: oneOf(causes),
  durationMs: v => integer(v,0,600_000), httpStatus: v => integer(v,100,599),
  line: v => integer(v,1,10_000_000), column: v => integer(v,1,10_000_000),
  module: v => v === 'three-d', revision: v => typeof v === 'string' && /^(?:[a-f0-9]{7,64}|unknown|development)$/.test(v),
  eventId:uuid, instanceId:uuid, relatedRequestId:uuid, clientAttemptId:uuid,
  repetitionCount:v => integer(v,1,1_000_000),
  firstOccurredAt: Number.isSafeInteger, lastOccurredAt:Number.isSafeInteger, occurredAt:Number.isSafeInteger,
};
export function valid(value: unknown, now: number): value is Envelope {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const e = value as Envelope;
  return Object.keys(e).every(k => Object.hasOwn(rules,k) && rules[k as keyof Envelope](e[k as keyof Envelope]))
    && (!e.exception || captures[e.exception.capture] === e.code)
    && ['module','phase','code','revision','eventId','instanceId','occurredAt','firstOccurredAt',
      'lastOccurredAt','repetitionCount'].every(k => Object.hasOwn(e,k))
    && e.firstOccurredAt === e.occurredAt && e.lastOccurredAt >= e.occurredAt
    && e.occurredAt > now - ttl && e.lastOccurredAt <= now + 60_000
    && e.lastOccurredAt - e.occurredAt <= ttl;
}
