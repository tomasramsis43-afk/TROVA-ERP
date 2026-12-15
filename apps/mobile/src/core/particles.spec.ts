import { dotY } from './particles';

describe('login particle height', () => {
  const d = { duration: 10000, phase: 0 };
  it('starts below the bottom, rises to the top and wraps', () => {
    expect(dotY(d, 800, 0)).toBe(810);
    expect(dotY(d, 800, 5000)).toBe(400);
    expect(dotY(d, 800, 10000)).toBe(810);
  });
  it('honours the starting phase', () => {
    expect(dotY({ duration: 10000, phase: 0.5 }, 800, 0)).toBe(400);
  });
});
