import { checkCredentials, explainAuthError } from './signIn';

describe('checkCredentials', () => {
  test('asks for whichever box is empty', () => {
    expect(() => checkCredentials('', '', true)).toThrow('Enter your email and a password first.');
    expect(() => checkCredentials('  ', 'secret1', false)).toThrow('Enter your email first.');
    expect(() => checkCredentials('ana@example.com', '', false)).toThrow('Enter your password first.');
  });

  test('catches an email that cannot be right', () => {
    for (const email of ['ana', 'ana@', 'ana@example', '@example.com', 'ana b@example.com'])
      expect(() => checkCredentials(email, 'secret1', true)).toThrow('Check your email address');
  });

  test('asks for a long enough password only when creating an account', () => {
    expect(() => checkCredentials('ana@example.com', '12345', true)).toThrow('at least 6 characters');
    expect(checkCredentials('ana@example.com', '12345', false).password).toBe('12345');
  });

  test('trims the email but leaves the password as typed', () => {
    expect(checkCredentials(' ana@example.com ', ' secret ', true)).toEqual({ email: 'ana@example.com', password: ' secret ' });
  });
});

describe('explainAuthError', () => {
  const error = (code: string | undefined, name = 'AuthApiError') => Object.assign(new Error('server words'), { code, name });

  test('puts common answers in plain words', () => {
    expect(explainAuthError(error('invalid_credentials')).message).toMatch(/email or password is not right/);
    expect(explainAuthError(error('email_not_confirmed')).message).toMatch(/confirm/i);
    expect(explainAuthError(error('user_already_exists')).message).toMatch(/Tap Sign in/);
    expect(explainAuthError(error('over_email_send_rate_limit')).message).toMatch(/later/);
    expect(explainAuthError(error(undefined, 'AuthRetryableFetchError')).message).toMatch(/internet/);
  });

  test('keeps the original words for anything else', () => {
    expect(explainAuthError(error('something_new')).message).toBe('server words');
  });
});
