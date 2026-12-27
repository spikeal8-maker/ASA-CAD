import { createCadMutationId } from '../host/CadMutationId';
import { currentCadClientRoute } from './routes';
import { LabDiagnosticQueue } from './LabDiagnosticQueue';
import { exception, methodOf, uuid, type Diagnostic } from './LabDiagnosticEvent';

const failures = {
  source: {code:'editor_runtime_error', phase:'refresh', category:'technical', operation:'project_read'},
  runtime: {code:'editor_runtime_error', phase:'runtime', category:'runtime'},
  geometry: {code:'editor_runtime_error', phase:'runtime', category:'nonconvergent'},
  render: {code:'render_failed', phase:'runtime', category:'technical'},
  startup: {code:'editor_start_failed', phase:'startup', category:'technical', operation:'project_read'},
  save: {code:'editor_runtime_error', phase:'save', category:'technical', operation:'project_save'},
  autosave: {code:'autosave_failed', phase:'save', category:'technical', operation:'project_save'},
} satisfies Record<string,Diagnostic>;

let queue: LabDiagnosticQueue | undefined;
function record(event: Diagnostic) {
  try { queue?.record(event); } catch { /* Reporting cannot interrupt an edit or a save. */ }
}

/** Deliberately accepts no exceptions, messages or model content. */
export function reportCadFailure(kind: keyof typeof failures) {
  record(failures[kind]);
}

export function reportEditorBoundaryFailure(reason: unknown) {
  if (queue) record({...failures.render, exception:exception('editor_boundary', reason)});
}

function apiContext(input: RequestInfo | URL, init: RequestInit | undefined, instance: string) {
  try {
    const req = input instanceof Request ? input : undefined;
    const url = new URL(req?.url ?? String(input), document.baseURI);
    if (url.origin !== location.origin ||
        !/^\/api\/(?:projects(?:$|\/)|auth\/me$|class-join\/me$|account\/avatar$)/.test(url.pathname)) return;
    const method = methodOf(init?.method ?? req?.method ?? 'GET');
    const read = method === 'GET' || method === 'HEAD';
    const operation = url.pathname.startsWith('/api/projects') ? read ? 'project_read' : 'project_save'
      : url.pathname === '/api/auth/me' ? 'auth_me' : 'other_api';
    const clientAttemptId = createCadMutationId();
    const headers = new Headers(init?.headers ?? req?.headers);
    headers.set('x-asa-diagnostic-instance', instance);
    headers.set('x-asa-diagnostic-module', 'three-d');
    headers.set('x-asa-client-attempt-id', clientAttemptId);
    const started = Date.now();
    const report = (response?: Response) => {
      const durationMs = Math.max(0, Math.min(600_000, Date.now() - started));
      if (response?.ok && durationMs < 10_000) return;
      const signal = init?.signal ?? req?.signal;
      const timeout = !response && signal?.aborted && signal.reason instanceof DOMException
        && signal.reason.name === 'TimeoutError';
      if (!response && read && signal?.aborted && !timeout) return;
      const id = response?.headers.get('x-request-id');
      record({code:response?.ok ? 'request_slow' : 'request_failed', phase:'request',
        method, operation, clientAttemptId, durationMs,
        ...(uuid(id) ? {relatedRequestId:id} : {}),
        ...(response?.status ? {httpStatus:response.status} : {}),
        ...(response?.ok ? {} : {failureKind:response ? 'http' : timeout ? 'timeout' : 'network'}),
      });
    };
    return {headers, report};
  } catch { return; }
}

export function installLabDiagnostics() {
  if (queue || currentCadClientRoute().kind !== 'editor') return;
  const request = window.fetch.bind(window);
  let instance: string;
  try {
    instance = createCadMutationId();
    queue = new LabDiagnosticQueue(request, instance);
  } catch { return; }
  window.addEventListener('online', queue.wake);
  window.addEventListener('pageshow', queue.wake);
  window.addEventListener('error', (event: Event) => {
    if (event instanceof ErrorEvent) {
      const {lineno, colno} = event;
      record({code:'window_error', phase:'runtime', exception:exception('window', event.error),
        ...(lineno > 0 && lineno <= 10_000_000 ? {line:lineno} : {}),
        ...(colno > 0 && colno <= 10_000_000 ? {column:colno} : {})});
    } else if (event.target instanceof HTMLScriptElement || event.target instanceof HTMLLinkElement &&
        event.target.rel === 'stylesheet') reportCadFailure('startup');
  }, true);
  window.addEventListener('webglcontextlost', () => reportCadFailure('render'), true);
  window.addEventListener('asa-live-error', () => reportCadFailure('runtime'));
  window.addEventListener('unhandledrejection', event => record({
    code:'unhandled_rejection', phase:'runtime', exception:exception('rejection', event.reason),
  }));
  // Capture before the project host binds fetch. Keep all other traffic,
  // including the diagnostic endpoint itself, outside this observer.
  window.fetch = (input, init) => {
    const context = apiContext(input, init, instance);
    if (!context) return request(input, init);
    return request(input, {...init, headers:context.headers}).then(response => {
      context.report(response);
      return response;
    }, error => {
      context.report();
      throw error;
    });
  };
  queue.wake();
}
