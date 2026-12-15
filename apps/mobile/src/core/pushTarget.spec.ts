import { pushTarget } from './pushTarget';

describe('pushTarget', () => {
  it('opens only the screens the server may name', () => {
    expect(pushTarget({ target: 'today' })).toBe('today');
    expect(pushTarget({ target: 'contracts' })).toBe('contracts');
    expect(pushTarget({ target: 'admin' })).toBeNull();
    expect(pushTarget(null)).toBeNull();
    expect(pushTarget('today')).toBeNull();
  });
});
