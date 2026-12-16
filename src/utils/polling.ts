/** First retry after a failure; doubles each time, up to the refresh interval. */
const FIRST_RETRY_MS = 2000;
/** Failures in a row before telling the user (about 6 s: a slow start is not an error). */
const FAILURES_BEFORE_ERROR = 3;

interface PollOptions<T> {
  load: () => Promise<T>;
  onData: (data: T) => void;
  /** Called once loading keeps failing, not for a single early miss. */
  onError: () => void;
  intervalMs: number;
}

/**
 * Load now, then refresh every `intervalMs`. A failed load (typically Home
 * Assistant not connected yet at startup) is retried within seconds instead of
 * waiting a whole interval. Returns the stop function.
 */
export function pollWithRetry<T>({ load, onData, onError, intervalMs }: PollOptions<T>): () => void {
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    let delay = intervalMs;
    try {
      const data = await load();
      if (stopped) return;
      failures = 0;
      onData(data);
    } catch {
      if (stopped) return;
      failures += 1;
      if (failures >= FAILURES_BEFORE_ERROR) onError();
      delay = Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), intervalMs);
    }
    timer = setTimeout(run, delay);
  };

  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
