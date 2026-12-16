import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollWithRetry } from './polling';

describe('pollWithRetry', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const INTERVAL = 300_000;

  it('loads within seconds when the first try comes too early', async () => {
    const load = vi.fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('HA not connected'))
      .mockResolvedValue('data');
    const onData = vi.fn();
    const onError = vi.fn();
    const stop = pollWithRetry({ load, onData, onError, intervalMs: INTERVAL });
    await vi.advanceTimersByTimeAsync(0);
    expect(onData).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onData).toHaveBeenCalledWith('data');
    // A single early miss is not worth an error on screen.
    expect(onError).not.toHaveBeenCalled();
    stop();
  });

  it('refreshes at the normal interval once loaded', async () => {
    const load = vi.fn(() => Promise.resolve(1));
    const stop = pollWithRetry({ load, onData: () => {}, onError: () => {}, intervalMs: INTERVAL });
    await vi.advanceTimersByTimeAsync(INTERVAL - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  it('reports repeated failures and backs off up to the interval', async () => {
    const load = vi.fn(() => Promise.reject(new Error('nope')));
    const onError = vi.fn();
    const stop = pollWithRetry({ load, onData: () => {}, onError, intervalMs: 10_000 });
    await vi.advanceTimersByTimeAsync(2000 + 4000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(8000);
    expect(load).toHaveBeenCalledTimes(4);
    // Never slower than the normal refresh.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(load).toHaveBeenCalledTimes(5);
    stop();
  });

  it('does nothing after stop, even if a load was running', async () => {
    let finish: (v: string) => void = () => {};
    const load = vi.fn(() => new Promise<string>(r => { finish = r; }));
    const onData = vi.fn();
    const stop = pollWithRetry({ load, onData, onError: () => {}, intervalMs: INTERVAL });
    stop();
    finish('late');
    await vi.advanceTimersByTimeAsync(INTERVAL * 2);
    expect(onData).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
