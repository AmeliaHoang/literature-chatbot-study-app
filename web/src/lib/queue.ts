// Answers and events are kept in the browser first and sent in batches, so
// a short network drop loses nothing. The queue survives a page reload.

export interface QueuedEvent {
  seq: number;
  item_id?: string | null;
  type: string;
  value?: string | null;
  char_count?: number;
  client_time: string;
}

export interface QueuedUiEvent {
  seq: number;
  type: string;
  turn_id?: string | null;
  copied_text?: string | null;
  detail?: unknown;
  client_time: string;
}

interface Stored {
  seq: number;
  answers: Record<string, string>;
  events: QueuedEvent[];
  ui: QueuedUiEvent[];
}

export class EventQueue {
  private key: string;
  private s: Stored;

  constructor(attemptId: string) {
    this.key = `study-queue-${attemptId}`;
    const raw = localStorage.getItem(this.key);
    // Sequence numbers start from the clock (10 ms steps since late 2025), so a
    // student who resumes on another computer never reuses an earlier number.
    this.s = raw ? JSON.parse(raw) : { seq: Math.floor((Date.now() - 1.76e12) / 10), answers: {}, events: [], ui: [] };
  }

  private save() {
    localStorage.setItem(this.key, JSON.stringify(this.s));
  }

  answer(itemId: string, response: string) {
    this.s.answers[itemId] = response;
    this.save();
  }

  event(e: Omit<QueuedEvent, "seq" | "client_time">) {
    this.s.events.push({ ...e, seq: ++this.s.seq, client_time: new Date().toISOString() });
    this.save();
  }

  ui(e: Omit<QueuedUiEvent, "seq" | "client_time">) {
    this.s.ui.push({ ...e, seq: ++this.s.seq, client_time: new Date().toISOString() });
    this.save();
  }

  /** What to send now. Call `ack` with the same snapshot once the server has it. */
  snapshot() {
    return {
      answers: Object.entries(this.s.answers).map(([item_id, response]) => ({ item_id, response })),
      events: [...this.s.events],
      ui_events: [...this.s.ui],
    };
  }

  ack(sent: ReturnType<EventQueue["snapshot"]>) {
    const sentEvents = new Set(sent.events.map((e) => e.seq));
    const sentUi = new Set(sent.ui_events.map((e) => e.seq));
    this.s.events = this.s.events.filter((e) => !sentEvents.has(e.seq));
    this.s.ui = this.s.ui.filter((e) => !sentUi.has(e.seq));
    for (const a of sent.answers) if (this.s.answers[a.item_id] === a.response) delete this.s.answers[a.item_id];
    this.save();
  }

  pending(): number {
    return this.s.events.length + this.s.ui.length + Object.keys(this.s.answers).length;
  }
}
