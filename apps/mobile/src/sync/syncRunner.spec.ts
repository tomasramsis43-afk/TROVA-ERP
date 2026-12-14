import type { SyncReport } from './syncEngine';

type NetListener = (s: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void;
type AppListener = (s: string) => void;

const mocks = {
  netListener: null as NetListener | null,
  appListener: null as AppListener | null,
  unsubscribeNet: jest.fn(),
  removeApp: jest.fn(),
  synchronize: jest.fn<Promise<SyncReport>, []>(),
};

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: (cb: NetListener) => { mocks.netListener = cb; return mocks.unsubscribeNet; } },
}));
jest.mock('react-native', () => ({
  AppState: { addEventListener: (_t: string, cb: AppListener) => { mocks.appListener = cb; return { remove: mocks.removeApp }; } },
}));
jest.mock('../api/client', () => ({ syncApi: {} }));
jest.mock('../db/database', () => ({ getDeviceId: async () => 'dev', store: {} }));
jest.mock('./syncEngine', () => ({ synchronize: () => mocks.synchronize() }));

import { startAutoSync } from './syncRunner';

const report = (over: Partial<SyncReport> = {}): SyncReport => ({ sent: 0, applied: 0, rejected: 0, pending: 0, pulled: true, ...over });
const online = () => mocks.netListener?.({ isConnected: true, isInternetReachable: true });
const offline = () => mocks.netListener?.({ isConnected: false, isInternetReachable: false });
/** Lets the pending promise chain (singleFlight → synchronize → onDone) settle. */
const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

describe('startAutoSync', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0); // no jitter: retries come after exactly 5s, 10s, 20s ...
    mocks.synchronize.mockReset();
    mocks.unsubscribeNet.mockReset();
    mocks.removeApp.mockReset();
    mocks.netListener = null;
    mocks.appListener = null;
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('does nothing while the phone is offline', async () => {
    const stop = startAutoSync(jest.fn());
    offline();
    mocks.appListener?.('active');
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(mocks.synchronize).not.toHaveBeenCalled();
    stop();
  });

  it('syncs once when the phone comes online and reports the result', async () => {
    mocks.synchronize.mockResolvedValue(report({ sent: 2, applied: 2 }));
    const onDone = jest.fn();
    const stop = startAutoSync(onDone);
    online();
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ applied: 2 }));
    jest.advanceTimersByTime(10 * 60_000);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1); // finished cleanly: no retry timer left behind
    stop();
  });

  it('retries with exponential backoff while operations are still pending, then stops once clear', async () => {
    mocks.synchronize
      .mockResolvedValueOnce(report({ pending: 3, pulled: false, error: 'offline' }))
      .mockResolvedValueOnce(report({ pending: 3, pulled: false, error: 'offline' }))
      .mockResolvedValueOnce(report({ sent: 3, applied: 3 }));
    const stop = startAutoSync(jest.fn());
    online();
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(4_999);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(2); // first retry after 5s

    jest.advanceTimersByTime(9_999);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(1);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(3); // second retry after 10s

    jest.advanceTimersByTime(10 * 60_000);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(3); // third run succeeded: no more retries
    stop();
  });

  it('keeps retrying when a run throws (for example an unrenewable session)', async () => {
    mocks.synchronize.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(report());
    const onDone = jest.fn();
    const stop = startAutoSync(onDone);
    online();
    await flush();
    expect(onDone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(5_000);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
    stop();
  });

  it('losing the network cancels a scheduled retry; coming back syncs immediately', async () => {
    mocks.synchronize.mockResolvedValueOnce(report({ pending: 1, pulled: false })).mockResolvedValue(report());
    const stop = startAutoSync(jest.fn());
    online();
    await flush();
    offline();
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
    online();
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(2);
    stop();
  });

  it('returning to the foreground triggers a sync only when online', async () => {
    mocks.synchronize.mockResolvedValue(report());
    const stop = startAutoSync(jest.fn());
    mocks.appListener?.('active'); // not online yet
    await flush();
    expect(mocks.synchronize).not.toHaveBeenCalled();

    online();
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
    mocks.appListener?.('background');
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
    mocks.appListener?.('active');
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stop() unsubscribes and cancels any pending retry', async () => {
    mocks.synchronize.mockResolvedValue(report({ pending: 1, pulled: false }));
    const stop = startAutoSync(jest.fn());
    online();
    await flush();
    stop();
    expect(mocks.unsubscribeNet).toHaveBeenCalled();
    expect(mocks.removeApp).toHaveBeenCalled();
    jest.advanceTimersByTime(10 * 60_000);
    await flush();
    expect(mocks.synchronize).toHaveBeenCalledTimes(1);
  });
});
