import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { PageHeading } from './UiParts.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';

export default function MyRegistration() {
  const [state, setState] = useState({ loading: true, data: null, error: '', busy: false });
  useEffect(() => {
    let active = true;
    portalApi
      .getMyRegistration()
      .then(data => active && setState({ loading: false, data, error: '', busy: false }))
      .catch(
        () =>
          active && setState({ loading: false, data: null, error: 'Your registration is unavailable.', busy: false }),
      );
    return () => {
      active = false;
    };
  }, []);
  if (!INTEGRATIONS.professionalRegister) return <Navigate to="/" replace />;
  const activate = async () => {
    if (state.busy) return;
    setState(old => ({ ...old, busy: true, error: '' }));
    try {
      await portalApi.activateRegistration();
      const data = await portalApi.getMyRegistration();
      setState({ loading: false, data, error: '', busy: false });
    } catch {
      setState(old => ({
        ...old,
        busy: false,
        error: 'We could not activate your registration. Please try again later.',
      }));
    }
  };
  const { entry, eligibility } = state.data || {};
  return (
    <div className="page narrow-page">
      <PageHeading
        eyebrow="PROFESSIONAL REGISTER"
        title="My registration"
        description="Review your Guild register entry."
      />
      {state.loading && <p role="status">Checking your registration…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {!state.loading && state.data && (
        <section className="surface padded" aria-label="Your register status">
          {entry ? (
            <>
              <h2>{entry.published ? 'Your entry is published' : 'Your entry is not published'}</h2>
              <dl className="detail-list">
                <div>
                  <dt>Registration status</dt>
                  <dd>{entry.status || 'Awaiting CRM status'}</dd>
                </div>
                <div>
                  <dt>End date</dt>
                  <dd>{entry.endDate || 'Not available yet'}</dd>
                </div>
              </dl>
              {entry.staffUnpublished && <p>The Guild has unpublished this entry. Please contact them for details.</p>}
            </>
          ) : (
            <>
              <h2>Activate your register entry</h2>
              {!eligibility?.membershipId && (
                <p>
                  A current Guild membership is needed. <Link to="/membership">View membership</Link>.
                </p>
              )}
              {eligibility?.membershipId && !eligibility.insuranceInForce && (
                <p>
                  Active Guild insurance is needed. <Link to="/insurance">View insurance</Link>.
                </p>
              )}
              {eligibility?.canActivate && INTEGRATIONS.registerWrites && (
                <button type="button" className="btn btn-primary" onClick={activate} disabled={state.busy}>
                  {state.busy ? 'Activating…' : 'Activate register entry'}
                </button>
              )}
              {eligibility?.canActivate && !INTEGRATIONS.registerWrites && (
                <p>Activation is awaiting CRM verification.</p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
