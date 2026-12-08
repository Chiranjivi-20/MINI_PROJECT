// Renders sign-in, sign-up, and password-reset forms with their page feedback.
import { useState } from 'react';
import AuthAlien from './AuthAlien';
import ThemeToggle from './ThemeToggle';
import { signIn, signUp } from '../auth/api';
import './AuthPage.css';

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function AuthPage({ theme, onToggleTheme }) {
  const [mode, setMode] = useState(() => (
    window.location.pathname === '/signup' ? 'sign-up' : 'sign-in'
  ));
  const [message, setMessage] = useState(() => {
    const authError = new URLSearchParams(window.location.search).get('authError');
    const googleErrors = {
      google_not_configured: 'Google sign-in needs OAuth credentials. See the backend setup instructions.',
      google_invalid_client: 'Google rejected the OAuth client. In backend/.env, use the Client ID and secret from the same active Web application OAuth client.',
      google_redirect_uri_mismatch: 'The Google OAuth redirect URI does not match the backend configuration.',
      google_account_conflict: 'An account already uses this email. Sign in with email and password instead.',
      google_access_denied: 'Google sign-in was cancelled.',
      google_failed: 'Google sign-in could not be completed. Check the backend terminal for details, then try again.',
    };
    if (googleErrors[authError]) {
      return googleErrors[authError];
    }
    return '';
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignUp = mode === 'sign-up';
  const isReset = mode === 'reset';

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setMessage('');
    window.history.replaceState(null, '', nextMode === 'sign-up' ? '/signup' : '/login');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (isReset) {
      setMessage('Password reset is not configured yet. Please contact the SkillSwap team.');
      return;
    }

    const values = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setMessage('');
    try {
      if (isSignUp) {
        await signUp({
          name: values.get('name'),
          email: values.get('email'),
          password: values.get('password'),
        });
      } else {
        await signIn({
          email: values.get('email'),
          password: values.get('password'),
        });
      }
      window.location.assign('/dashboard');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page" data-theme={theme}>
      <div className="auth-theme-control">
        <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
      </div>
      <section className="auth-welcome-panel" aria-label="Welcome">
        <div className="auth-visual">
          <AuthAlien />
          <div className="auth-alien-copy">
            <p className="auth-alien-caption">
              {isSignUp ? "Let's get you set up." : 'Good to see you again.'}
            </p>
            <p className="auth-alien-subcaption">
              {isSignUp
                ? 'Create an account and start sharing your skills.'
                : 'Sign in to pick up right where you left off.'}
            </p>
          </div>
        </div>
      </section>

      <section className="auth-form-panel" aria-label="Account access">
        <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">Welcome!</h1>
        <p className="auth-mode-title">
          {isReset ? 'Reset Password' : isSignUp ? 'Create Account' : 'Sign In'}
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignUp && (
            <label className="auth-input">
              <span className="auth-input-icon" aria-hidden="true">◉</span>
              <input name="name" type="text" autoComplete="name" placeholder="Full name" required />
            </label>
          )}

          <label className="auth-input">
            <span className="auth-input-icon"><MailIcon /></span>
            <input name="email" type="email" autoComplete="email" placeholder="Email" required />
          </label>

          {!isReset && (
            <label className="auth-input">
              <span className="auth-input-icon"><LockIcon /></span>
              <input
                name="password"
                type="password"
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                placeholder="Password"
                minLength="8"
                required
              />
            </label>
          )}

          {!isSignUp && !isReset && (
            <button
              className="auth-text-button auth-forgot"
              type="button"
              onClick={() => changeMode('reset')}
            >
              Forgot your password?
            </button>
          )}

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Please wait…' : isReset ? 'Send Reset Link' : isSignUp ? 'Sign Up' : 'Sign In'}
          </button>
        </form>

        {!isReset && (
          <>
            <div className="auth-divider"><span>or</span></div>
            <button
              className="auth-google"
              type="button"
              onClick={() => window.location.assign('/api/auth/google')}
            >
              <span className="auth-google-g" aria-hidden="true">G</span>
              Sign in with Google
            </button>
            <p className="auth-switch-prompt">
              {isSignUp ? 'Already have an account?' : 'Don’t have an account yet?'}
            </p>
            <button
              className="auth-switch"
              type="button"
              onClick={() => changeMode(isSignUp ? 'sign-in' : 'sign-up')}
            >
              {isSignUp ? 'Sign In' : 'Sign Up'}
            </button>
          </>
        )}

        {isReset && (
          <button
            className="auth-switch"
            type="button"
            onClick={() => changeMode('sign-in')}
          >
            Back to Sign In
          </button>
        )}

        {message && <p className="auth-message" role="status">{message}</p>}
        </section>
      </section>
    </main>
  );
}
