import React, { useEffect, useState } from 'react';
import { ReviewedLabel } from '../LegalLinks.jsx';
import { ArrowLeft, KeyRound, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { portalApi, INTEGRATIONS } from '../services/api.js';
import { ContactDetails, ContactPreferences } from '../AccountProfile.jsx';
import { signupCopy } from '../returnRoutes.js';
import { RenewalAccount } from '../RenewalAccount.jsx';

export function CatalystSignIn({ returnTo = '/' }) {
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    let mounted = true;
    portalApi
      .signInEmbed('catalyst-login-widget')
      .then(() => {
        if (mounted) setStatus('ready');
      })
      .catch(err => {
        if (mounted) {
          console.warn('Sign-in form failed to load:', err && err.message);
          setStatus('error');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <div className="auth-card">
      <h2>Member sign in</h2>
      {status === 'loading' && <p role="status">Loading the sign-in form…</p>}
      {status === 'error' && (
        <div className="auth-unavailable" role="alert">
          <ShieldAlert size={17} />
          Sign-in is temporarily unavailable. Please try again shortly.
        </div>
      )}
      <div id="catalyst-login-widget" className="catalyst-widget" aria-label="Sign-in form" />
      <p className="auth-small">
        New to the Guild? <Link to="/signup">Create an account</Link>
      </p>
      <Link className="back-link" to={returnTo}>
        <ArrowLeft size={16} /> Return to your application
      </Link>
    </div>
  );
}
export function CatalystRegistration({ returnTo = '/' }) {
  const copy = signupCopy(returnTo, INTEGRATIONS.signupRedirect);
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await portalApi.register({
        firstName: String(form.get('firstName') || ''),
        lastName: String(form.get('lastName') || ''),
        email: String(form.get('email') || ''),
        returnTo,
      });
      setMessage(copy.done);
    } catch (e) {
      console.warn('Account request failed:', e && e.message);
      setMessage('We could not create your account. Please check your details and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="auth-card" onSubmit={submit}>
      <h2>Your account details</h2>
      <p>{copy.intro}</p>
      <div className="auth-double">
        <div>
          <label htmlFor="live-first">First name</label>
          <input id="live-first" name="firstName" required autoComplete="given-name" />
        </div>
        <div>
          <label htmlFor="live-last">Surname</label>
          <input id="live-last" name="lastName" required autoComplete="family-name" />
        </div>
      </div>
      <label htmlFor="live-email">Email address</label>
      <input id="live-email" name="email" type="email" required autoComplete="email" />
      <label className="auth-checkbox">
        <input type="checkbox" required />
        <ReviewedLabel />
      </label>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>
      {message && (
        <div className="auth-unavailable" role="status">
          {message}
        </div>
      )}
      <p className="auth-small">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
      <Link className="back-link" to={returnTo}>
        <ArrowLeft size={16} /> Return to your application
      </Link>
    </form>
  );
}
export function CatalystAccountOverview() {
  const [result, setResult] = useState({ loading: true, user: null, error: '' }),
    [logoutError, setLogoutError] = useState('');
  useEffect(() => {
    let active = true;
    portalApi
      .getIdentity()
      .then(user => {
        if (active) setResult({ loading: false, user, error: '' });
      })
      .catch(err => {
        if (active) setResult({ loading: false, user: null, error: err.message });
      });
    return () => {
      active = false;
    };
  }, []);
  const logout = async () => {
    try {
      await portalApi.signOut();
    } catch (err) {
      console.warn('Sign-out failed:', err && err.message);
      setLogoutError('We could not sign you out. Please try again.');
    }
  };
  const [reset, setReset] = useState({ busy: false, message: '', ok: false });
  const sendReset = async () => {
    if (reset.busy) return;
    setReset({ busy: true, message: '', ok: false });
    try {
      await portalApi.requestPasswordReset();
      setReset({
        busy: false,
        ok: true,
        message:
          'We have emailed you a link to choose a new password. It can take a few minutes to arrive, so please check your junk folder too.',
      });
    } catch (err) {
      console.warn('Password reset request failed:', err && err.message);
      setReset({ busy: false, ok: false, message: 'We could not send the reset email. Please try again shortly.' });
    }
  };
  return (
    <div className="page account-page">
      <div className="page-heading">
        <div>
          <small className="eyebrow">YOUR ACCOUNT</small>
          <h1>My account</h1>
          <p>Your Guild account details.</p>
        </div>
      </div>
      {result.loading && <p role="status">Checking your signed-in session…</p>}
      {result.error && (
        <div className="notice" role="alert">
          <strong>Please sign in</strong>
          <span>
            Sign in to see your account. <Link to="/login">Sign in</Link>
          </span>
        </div>
      )}
      {result.user && (
        <div className="surface padded">
          <h2>{[result.user.firstName, result.user.lastName].filter(Boolean).join(' ') || 'Guild account'}</h2>
          <dl className="detail-list">
            <div>
              <dt>Email</dt>
              <dd>{result.user.email}</dd>
            </div>
            <div>
              <dt>Portal ID</dt>
              <dd>{result.user.userId}</dd>
            </div>
          </dl>
          <div className="notice">
            <strong>Your membership, insurance and accreditation</strong>
            <span>
              Find them on the <Link to="/membership">Membership and Insurance</Link> and{' '}
              <Link to="/accreditation">Accreditation</Link> pages. New here?{' '}
              <Link to="/membership/buy">Join the Guild</Link>.
            </span>
          </div>
          {INTEGRATIONS.profile && <ContactDetails />}
          {INTEGRATIONS.profile && <ContactPreferences />}
          {INTEGRATIONS.professionalRegister && (
            <div className="notice">
              <strong>Professional Register</strong>
              <span>
                <Link to="/my-registration">View my registration</Link>
              </span>
            </div>
          )}
          {INTEGRATIONS.renewalAccount && <RenewalAccount />}
          <section className="account-password" aria-labelledby="password-heading">
            <h3 id="password-heading">Password</h3>
            <p>We will email a link to {result.user.email || 'your email address'} so you can choose a new password.</p>
            <button type="button" className="btn btn-secondary" onClick={sendReset} disabled={reset.busy}>
              <KeyRound size={16} /> {reset.busy ? 'Sending…' : 'Reset password'}
            </button>
            {reset.message && (
              <div className={reset.ok ? 'notice' : 'auth-unavailable'} role={reset.ok ? 'status' : 'alert'}>
                {reset.ok ? <span>{reset.message}</span> : reset.message}
              </div>
            )}
          </section>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            <KeyRound size={16} /> Sign out
          </button>
        </div>
      )}
      {logoutError && (
        <div className="notice" role="alert">
          <strong>Sign-out unavailable</strong>
          <span>{logoutError}</span>
        </div>
      )}
    </div>
  );
}
