import { redirectFor } from './route-access';

describe('page access without a session', () => {
  it('sends signed-out visitors of app pages to sign-in', () => {
    expect(redirectFor('/dashboard', false)).toBe('/login');
    expect(redirectFor('/', false)).toBe('/login');
    expect(redirectFor('/login-history', false)).toBe('/login');
  });

  it('lets signed-out visitors open sign-in and the reset / invitation link', () => {
    expect(redirectFor('/login', false)).toBeNull();
    expect(redirectFor('/reset-password', false)).toBeNull();
  });

  it('sends a signed-in user away from sign-in but still opens a reset link', () => {
    expect(redirectFor('/login', true)).toBe('/dashboard');
    expect(redirectFor('/reset-password', true)).toBeNull();
    expect(redirectFor('/sales', true)).toBeNull();
  });
});
