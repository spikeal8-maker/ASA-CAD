/** A single idle WASM instance. No project, shapes, session, solver or history. */
export class IdlePartKernel<T> {
  private slot?: { key: string; value: T; remaining: number; expires: number; timer: ReturnType<typeof setTimeout> };

  constructor(private readonly idleMs = 10000, private readonly maxUses = 32) {}

  async take(key: string | undefined, create: () => Promise<T>) {
    const idle = this.slot;
    this.slot = undefined;
    if (idle) clearTimeout(idle.timer);
    const reuse = idle && key === idle.key && performance.now() < idle.expires;
    const value = reuse ? idle.value : await create();
    const remaining = (reuse ? idle.remaining : this.maxUses) - 1;
    let returned = false;
    return { value, release: () => {
      if (returned) return;
      returned = true;
      if (key && remaining > 0) this.put(key, value, remaining);
    } };
  }

  private put(key: string, value: T, remaining: number) {
    if (this.slot) clearTimeout(this.slot.timer);
    const timer = setTimeout(() => {
      if (this.slot?.timer === timer) this.slot = undefined;
    }, this.idleMs);
    this.slot = { key, value, remaining, expires: performance.now() + this.idleMs, timer };
  }
}
