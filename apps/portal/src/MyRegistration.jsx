import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { PageHeading } from './UiParts.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import {
  activationFailure,
  registrationRedirect,
  registrationView,
  shouldLoadRegistration,
} from './registrationState.js';

export default function MyRegistration() {
  const enabled = INTEGRATIONS.professionalRegister;
  const [state, setState] = useState({ loading: true, data: null, error: '', busy: false, reason: null });
  useEffect(() => {
    if (!shouldLoadRegistration(enabled)) return undefined;
    let active = true;
    portalApi
      .getMyRegistration()
      .then(data => active && setState({ loading: false, data, error: '', busy: false, reason: null }))
      .catch(
        () =>
          active &&
          setState({
            loading: false,
            data: null,
            error: 'Your registration is unavailable.',
            busy: false,
            reason: null,
          }),
      );
    return () => {
      active = false;
    };
  }, [enabled]);
  const redirect = registrationRedirect(enabled);
  if (redirect) return <Navigate to={redirect} replace />;
  const activate = async () => {
    if (state.busy) return;
    setState(old => ({ ...old, busy: true, error: '', reason: null }));
    try {
      await portalApi.activateRegistration();
      const data = await portalApi.getMyRegistration();
      setState({ loading: false, data, error: '', busy: false, reason: null });
    } catch (error) {
      setState(old => ({ ...old, busy: false, ...activationFailure(error) }));
    }
  };
  const view = registrationView(state.data, { writesEnabled: INTEGRATIONS.registerWrites, reason: state.reason });
  return (
    <div className="page narrow-page">
      <PageHeading
        eyebrow="PROFESSIONAL REGISTER"
        title="My registration"
        description="Review your Guild register entry."
      />
      {state.loading && <p role="status">Checking your registration…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {!state.loading && view && (
        <section className="surface padded" aria-label="Your register status">
          {view.kind === 'entry' ? (
            <>
              <h2>{view.title}</h2>
              <dl className="detail-list">
                <div>
                  <dt>Registration status</dt>
                  <dd>
                    <span className="status">{view.status}</span>
                  </dd>
                </div>
                <div>
                  <dt>End date</dt>
                  <dd>{view.endDate}</dd>
                </div>
              </dl>
              {view.note && <p>{view.note}</p>}
              {INTEGRATIONS.businessListings && (
                <p>
                  <Link className="btn btn-secondary" to="/my-business">
                    Manage my business listings
                  </Link>
                </p>
              )}
            </>
          ) : (
            <>
              <h2>Activate your register entry</h2>
              {view.kind === 'membership' && (
                <p>
                  A current Guild membership is needed. <Link to="/membership">View membership</Link>.
                </p>
              )}
              {view.kind === 'pending' && (
                <p>
                  Pending evidence: active Guild insurance is needed before your entry can be activated.{' '}
                  <Link to="/insurance/buy">Get insurance or a quote</Link> or{' '}
                  <Link to="/insurance">view your insurance</Link>.
                </p>
              )}
              {view.kind === 'unavailable' && <p>Your registration cannot be activated yet.</p>}
              {view.kind === 'ready' && (
                <button type="button" className="btn btn-primary" onClick={activate} disabled={state.busy}>
                  {state.busy ? 'Activating…' : 'Activate register entry'}
                </button>
              )}
              {view.kind === 'awaiting' && <p>Activation is awaiting CRM verification.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}
