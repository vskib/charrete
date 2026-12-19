/** Supabase's own minimum. A project can ask for more; the server then says so. */
const MIN_PASSWORD = 6;

/** Checks the form before anything is sent. An empty form would otherwise count as an anonymous sign-up. */
export function checkCredentials(typedEmail: string, password: string, create: boolean): { email: string; password: string } {
  const email = typedEmail.trim();
  if (!email && !password) throw new Error(`Enter your email and ${create ? 'a' : 'your'} password first.`);
  if (!email) throw new Error('Enter your email first.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Check your email address. It should look like name@example.com.');
  if (!password) throw new Error(`Enter ${create ? 'a' : 'your'} password first.`);
  if (create && password.length < MIN_PASSWORD) throw new Error(`Choose a password with at least ${MIN_PASSWORD} characters.`);
  return { email, password };
}

const PLAIN: Record<string, string> = {
  invalid_credentials: 'The email or password is not right. If you are new here, tap Create account.',
  email_not_confirmed: 'Confirm your email first: open the link in the message we sent you, then sign in.',
  user_already_exists: 'This email already has an account. Tap Sign in instead.',
  email_exists: 'This email already has an account. Tap Sign in instead.',
  over_email_send_rate_limit: 'Too many confirmation emails were sent. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
};

export function explainAuthError(error: Error & { code?: string }): Error {
  if (error.name === 'AuthRetryableFetchError') return new Error('Could not reach the cloud. Check your internet connection and try again.');
  return new Error((error.code && PLAIN[error.code]) || error.message);
}
