import { type LoggedEvent, TIME_EVENT } from '../protocol.js';

/** The time updates have a list of their own, so they never push out the other events. */
const MAX_EVENTS = 2000;
const MAX_TIME_EVENTS = 300;
/** The most events of one answer; the next poll gets the rest */
const MAX_BATCH = 500;

export class EventLog {
  private seq = 0;
  private readonly events: LoggedEvent[] = [];
  private readonly timeEvents: LoggedEvent[] = [];
  private lastDropped = 0;

  add(event: Omit<LoggedEvent, 'seq'>): void {
    const logged = { seq: ++this.seq, ...event };
    if (event.name === TIME_EVENT) {
      this.timeEvents.push(logged);
      if (this.timeEvents.length > MAX_TIME_EVENTS) this.timeEvents.shift();
      return;
    }
    this.events.push(logged);
    if (this.events.length > MAX_EVENTS) this.lastDropped = this.events.shift()!.seq;
  }

  /** The events after `seq`, oldest first. A dropped time update does not count as missed. */
  after(seq: number): { events: LoggedEvent[]; missed: boolean } {
    const newer = (event: LoggedEvent) => event.seq > seq;
    const events = [...this.events.filter(newer), ...this.timeEvents.filter(newer)]
      .sort((a, b) => a.seq - b.seq)
      .slice(0, MAX_BATCH);
    return { events, missed: this.lastDropped > seq };
  }
}
