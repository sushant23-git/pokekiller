// Lightweight decoupled event bus
export class EventBus {
  constructor() { this.map = new Map(); }
  on(event, fn) {
    if (!this.map.has(event)) this.map.set(event, new Set());
    this.map.get(event).add(fn);
    return () => this.map.get(event)?.delete(fn);
  }
  emit(event, payload) {
    const set = this.map.get(event);
    if (!set) return;
    for (const fn of set) fn(payload);
  }
}
export const bus = new EventBus();
