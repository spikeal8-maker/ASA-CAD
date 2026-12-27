import { envelope, fingerprint, ttl, valid, type Diagnostic, type Envelope } from './LabDiagnosticEvent';

const key = 'asa-cad:diagnostics:v1';
const capacity = 40;
const perMinute = 24;
const retryCap = 300_000;

function retryDelay(response: Response) {
  const hint = response.headers.get('Retry-After')?.trim() ?? '';
  const delay = /^\d+$/.test(hint) ? Number(hint) * 1000 : Date.parse(hint) - Date.now();
  return delay > 0 ? Math.min(delay, retryCap) : 0;
}

/** One in-flight event per tab. Uncertain replies retry the same immutable
 * eventId. Later repetitions form another aggregate instead of changing it. */
export class LabDiagnosticQueue {
  private queue: Envelope[] = [];
  private readonly sealed = new WeakSet<Envelope>();
  private readonly recent = new Map<string, number>();
  private attempts: number[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private active = false;
  private failures = 0;
  private retryAt = 0;

  constructor(private readonly request: typeof fetch, private readonly instanceId: string) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      const saved = raw.length < 50_000 ? JSON.parse(raw) : null;
      const now = Date.now();
      if (Array.isArray(saved?.events)) {
        for (const event of saved.events.slice(0, capacity)) {
          if (!valid(event, now)) continue;
          this.sealed.add(event);
          this.queue.push(event);
        }
        if (Number.isSafeInteger(saved.retryAt)) this.retryAt = Math.min(now + retryCap, saved.retryAt);
      }
      this.persist();
    } catch { /* Without storage the current page can still report. */ }
  }

  private persist() {
    try {
      if (this.queue.length) sessionStorage.setItem(key, JSON.stringify({events:this.queue, retryAt:this.retryAt}));
      else sessionStorage.removeItem(key);
    } catch { /* Quota errors must never block draft recovery. */ }
  }

  record(data: Diagnostic) {
    const now = Date.now();
    const event = envelope(data, this.instanceId, now);
    if (!valid(event, now)) return;
    this.queue = this.queue.filter(e => now - e.occurredAt < ttl);
    const id = fingerprint(event);
    const same = this.queue.find(e => !this.sealed.has(e) && fingerprint(e) === id);
    if (same) {
      same.lastOccurredAt = Math.max(same.lastOccurredAt, now);
      same.repetitionCount = Math.min(same.repetitionCount + 1, 1_000_000);
    } else {
      if (this.queue.length >= capacity) return;
      this.queue.push(event);
    }
    this.persist();
    this.wake();
  }

  wake = () => {
    if (this.active || !this.queue.length) return;
    clearTimeout(this.timer);
    const now = Date.now();
    this.queue = this.queue.filter(e => now - e.occurredAt < ttl);
    if (!this.queue.length) { this.persist(); return; }
    for (const [k, until] of this.recent) if (until <= now) this.recent.delete(k);
    const ready = (e: Envelope) => this.sealed.has(e) ? 0 : this.recent.get(fingerprint(e)) ?? 0;
    const event = this.queue.reduce((a,b) => ready(a) <= ready(b) ? a : b);
    this.attempts = this.attempts.filter(t => t > now - 60_000);
    const budget = this.attempts.length >= perMinute ? this.attempts[0] + 60_000 : 0;
    const delay = Math.max(this.retryAt, budget, ready(event)) - now;
    if (delay > 0) { this.timer = setTimeout(this.wake, delay); return; }
    this.active = true;
    this.attempts.push(now);
    this.recent.set(fingerprint(event), now + 10_000);
    this.sealed.add(event);
    void this.send(event);
  };

  private async send(event: Envelope) {
    let delay = 0;
    let done = false;
    try {
      const response = await this.request('/api/diagnostics/client', {
        method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
        referrerPolicy:'no-referrer', keepalive:true, signal:AbortSignal.timeout(12_000),
        headers:{'Content-Type':'application/json'}, body:JSON.stringify(event),
      });
      if (response.status === 202) done = (await response.json())?.accepted === true;
      else if ([408,429].includes(response.status) || response.status >= 500) delay = retryDelay(response);
      else if (response.status >= 400) done = true; // Permanent rejection.
    } catch { /* Timeout, network loss or unreadable acknowledgement. */ }
    if (done) {
      this.queue = this.queue.filter(e => e !== event);
      this.failures = this.retryAt = 0;
    } else {
      const backoff = Math.min(30_000, 1000 * 2 ** Math.min(5, this.failures++));
      this.retryAt = Date.now() + Math.max(delay, backoff) + Math.floor(Math.random() * backoff);
    }
    this.active = false;
    this.persist();
    this.wake();
  }
}
