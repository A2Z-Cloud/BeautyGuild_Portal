import React, { useEffect, useState } from 'react';
import { INTEGRATIONS, portalApi } from './services/api.js';
import { autoRenewControl, renewalRows } from './renewalAccount.js';

export function RenewalAccount() {
  const [state, setState] = useState({ loading: true, items: [], preferences: null, error: '' });
  // Which item is asking "are you sure", which is saving, and the last result per item.
  const [confirming, setConfirming] = useState('');
  const [saving, setSaving] = useState('');
  const [result, setResult] = useState({});
  async function change(item, control) {
    const key = item.kind + item.id;
    setSaving(key);
    setConfirming('');
    try {
      await portalApi.saveAutoRenew(control.service, control.next);
      setState(prev => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          [item.kind]: { ...prev.preferences?.[item.kind], autoRenew: control.next },
        },
      }));
      setResult(prev => ({
        ...prev,
        [key]: { ok: true, text: control.next ? 'Auto-renewal is on.' : 'Auto-renewal is off.' },
      }));
    } catch {
      setResult(prev => ({
        ...prev,
        [key]: { ok: false, text: 'We could not save that change. Please try again, or contact the Guild.' },
      }));
    } finally {
      setSaving('');
    }
  }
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
          {(() => {
            const key = item.kind + item.id;
            const control = INTEGRATIONS.autoRenewOptOut ? autoRenewControl(item, state.preferences) : null;
            return (
              <>
                {control && confirming !== key && (
                  <p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={saving === key}
                      onClick={() => (control.confirm ? setConfirming(key) : change(item, control))}
                    >
                      {saving === key ? 'Saving…' : control.button}
                    </button>
                  </p>
                )}
                {control && confirming === key && (
                  <div role="group" aria-label="Confirm turning off auto-renewal">
                    <p>{control.confirm}</p>
                    <button type="button" className="btn btn-primary" onClick={() => change(item, control)}>
                      Yes, turn it off
                    </button>{' '}
                    <button type="button" className="btn btn-secondary" onClick={() => setConfirming('')}>
                      Keep auto-renewal on
                    </button>
                  </div>
                )}
                {result[key] && <p role={result[key].ok ? 'status' : 'alert'}>{result[key].text}</p>}
                <p className="muted">
                  {control
                    ? 'Switching payment plans will be available after the payment integration is verified.'
                    : 'Changing auto-renewal or switching payment plans will be available after the payment integration is verified.'}
                </p>
              </>
            );
          })()}
        </div>
      ))}
    </section>
  );
}
