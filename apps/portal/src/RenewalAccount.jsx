import React, { useEffect, useState } from 'react';
import { INTEGRATIONS, portalApi } from './services/api.js';
import { renewalRows } from './renewalAccount.js';

export function RenewalAccount() {
  const [state, setState] = useState({ loading: true, items: [], preferences: null, error: '' });
  useEffect(() => {
    let active = true;
    // The preference is K11's (GET /portal/auto-renew); a failed or switched-off read just leaves it unknown.
    const preferences = INTEGRATIONS.autoRenewOptOut ? portalApi.getAutoRenew().catch(() => null) : null;
    Promise.all([portalApi.getRenewalAccount(), preferences])
      .then(([items, prefs]) => active && setState({ loading: false, items, preferences: prefs, error: '' }))
      .catch(
        () =>
          active &&
          setState({ loading: false, items: [], preferences: null, error: 'Renewal details are unavailable.' }),
      );
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="account-profile" aria-labelledby="renewals-heading">
      <h3 id="renewals-heading">Renewals and payments</h3>
      {state.loading && <p role="status">Loading renewal details…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {!state.loading && !state.error && !state.items.length && (
        <p>No renewal details are available for your account.</p>
      )}
      {state.items.map(item => (
        <div key={item.kind + item.id} className="surface padded">
          <h4>{item.kind === 'membership' ? 'Membership' : 'Insurance'} renewal</h4>
          <dl className="detail-list">
            {renewalRows(item, state.preferences).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="muted">
            Changing auto-renewal or switching payment plans will be available after the payment integration is
            verified.
          </p>
        </div>
      ))}
    </section>
  );
}
