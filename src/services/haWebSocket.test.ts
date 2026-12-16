import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAConnection } from './haWebSocket';

/** Just enough of a browser WebSocket to play Home Assistant's auth handshake. */
class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  constructor() { FakeSocket.last = this; }
  send(raw: string) { this.sent.push(JSON.parse(raw)); }
  close() { this.readyState = 3; this.onclose?.(); }
  receive(msg: unknown) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.(); }
}

describe('HAConnection.isConnected', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('window', { location: { protocol: 'http:' } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is only true once Home Assistant accepted the token', () => {
    const ha = new HAConnection({ url: 'ha.local', port: 8123, token: 't' }, {});
    ha.connect();
    expect(ha.isConnected).toBe(false);
    FakeSocket.last.open();
    // Anything sent now would be read as a malformed auth message and drop the socket.
    expect(ha.isConnected).toBe(false);
    FakeSocket.last.receive({ type: 'auth_required' });
    expect(ha.isConnected).toBe(false);
    FakeSocket.last.receive({ type: 'auth_ok' });
    expect(ha.isConnected).toBe(true);
    ha.dispose();
  });

  it('needs a new handshake after a reconnect', () => {
    const ha = new HAConnection({ url: 'ha.local', port: 8123, token: 't' }, {});
    ha.connect();
    FakeSocket.last.open();
    FakeSocket.last.receive({ type: 'auth_ok' });
    FakeSocket.last.close();
    expect(ha.isConnected).toBe(false);
    vi.advanceTimersByTime(5000);
    FakeSocket.last.open();
    expect(ha.isConnected).toBe(false);
    ha.dispose();
  });
});

describe('HAConnection.connect', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reports a malformed address instead of throwing', () => {
    vi.stubGlobal('window', { location: { protocol: 'https:' } });
    vi.stubGlobal('WebSocket', class { constructor() { throw new SyntaxError('The string did not match the expected pattern.'); } });
    const onStatusChanged = vi.fn();
    const ha = new HAConnection({ url: '', port: 8123, token: '' }, { onStatusChanged });
    expect(() => ha.connect()).not.toThrow();
    expect(onStatusChanged).toHaveBeenLastCalledWith('error');
    expect(ha.isConnected).toBe(false);
  });
});
