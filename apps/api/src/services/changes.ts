interface Listener {
  onChange: () => void;
  onClose: () => void;
}

/**
 * Tells every open app that the data changed, so it can reload without a refresh.
 * The services call `emit` after each successful write, whoever asked for it
 * (web, Android or MCP). One instance per server.
 */
export class Changes {
  private readonly listeners = new Set<Listener>();
  private isClosed = false;

  /** True once the server is shutting down: no new listeners. */
  get closed(): boolean {
    return this.isClosed;
  }

  /** Number of apps listening right now. */
  get size(): number {
    return this.listeners.size;
  }

  /** Returns the function that stops listening. After `close`, the listener is ended at once. */
  subscribe(onChange: () => void, onClose: () => void = () => {}): () => void {
    if (this.isClosed) {
      onClose();
      return () => {};
    }
    const listener: Listener = { onChange, onClose };
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** A listener that throws must never break the write that caused the change. */
  emit(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener.onChange();
      } catch {
        this.listeners.delete(listener);
      }
    }
  }

  /** Ends every stream and takes no new ones. Used when the server shuts down. */
  close(): void {
    this.isClosed = true;
    const all = [...this.listeners];
    this.listeners.clear();
    for (const listener of all) {
      try {
        listener.onClose();
      } catch {
        // Already gone.
      }
    }
  }
}
