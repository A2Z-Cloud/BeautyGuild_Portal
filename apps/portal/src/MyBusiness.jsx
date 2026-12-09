import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { PageHeading } from './UiParts.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import { ABOUT_MAX, AREAS_MAX, EMAIL_MAX, NAME_MAX, NAME_MIN, SOCIAL_MAX } from './businessListingRules.js';
import {
  businessRedirect,
  listingLevelText,
  listingProblem,
  saveErrorMessage,
  shouldLoadBusinesses,
  withCreatedListing,
} from './myBusinessState.js';

const blank = {
  name: '',
  about: '',
  publicEmail: '',
  instagram: '',
  facebook: '',
  deliveryModes: [],
  areasCovered: '',
};
const modes = ['Salon', 'Therapist home', 'Mobile'];
export default function MyBusiness() {
  const enabled = INTEGRATIONS.businessListings;
  const [state, setState] = useState({ loading: true, listings: [], error: '' });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!shouldLoadBusinesses(enabled)) return undefined;
    let active = true;
    portalApi
      .listMyBusinesses()
      .then(listings => active && setState({ loading: false, listings, error: '' }))
      .catch(
        () => active && setState({ loading: false, listings: [], error: 'Your business listings are unavailable.' }),
      );
    return () => {
      active = false;
    };
  }, [enabled]);
  const redirect = businessRedirect(enabled);
  if (redirect) return <Navigate to={redirect} replace />;
  const start = listing => {
    setEditing(listing?.id || 'new');
    setForm(listing ? Object.fromEntries(Object.keys(blank).map(key => [key, listing[key]])) : blank);
  };
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const save = async event => {
    event.preventDefault();
    if (saving) return;
    const problem = listingProblem(form);
    if (problem) {
      setState(old => ({ ...old, error: problem }));
      return;
    }
    setSaving(true);
    setState(old => ({ ...old, error: '' }));
    try {
      let created = null;
      if (editing === 'new') created = await portalApi.createMyBusiness(form);
      else await portalApi.updateMyBusiness(editing, form);
      const listings = withCreatedListing(await portalApi.listMyBusinesses(), created);
      setState({ loading: false, listings, error: '' });
      setEditing(null);
    } catch (error) {
      setState(old => ({ ...old, error: saveErrorMessage(error) }));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="page narrow-page">
      <PageHeading
        eyebrow="PROFESSIONAL REGISTER"
        title="My business"
        description="Manage the basic details of your business listing."
      />
      {state.loading && <p role="status">Loading your businesses…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {!state.loading && !state.listings.length && (
        <p>
          No business listing is linked to your registration. <Link to="/my-registration">View my registration</Link>.
        </p>
      )}
      {state.listings.map(listing => (
        <section className="surface padded" key={listing.id}>
          <h2>{listing.name}</h2>
          <p>{listingLevelText(listing)}</p>
          {listing.staffUnpublished && <p>The Guild has unpublished this listing.</p>}
          {INTEGRATIONS.businessListingWrites && (
            <button type="button" className="btn btn-secondary" onClick={() => start(listing)}>
              Edit basic details
            </button>
          )}
        </section>
      ))}
      {INTEGRATIONS.businessListingWrites && !editing && (
        <button type="button" className="btn btn-primary" onClick={() => start(null)}>
          Add a business
        </button>
      )}
      {editing && (
        <form className="surface padded" onSubmit={save}>
          <h2>{editing === 'new' ? 'Add a business' : 'Edit business details'}</h2>
          <label htmlFor="business-name">Business name</label>
          <input
            id="business-name"
            required
            minLength={NAME_MIN}
            maxLength={NAME_MAX}
            value={form.name}
            onChange={e => set('name', e.target.value)}
          />
          <label htmlFor="business-about">About your business</label>
          <textarea
            id="business-about"
            maxLength={ABOUT_MAX}
            value={form.about}
            onChange={e => set('about', e.target.value)}
          />
          <label htmlFor="business-email">Public email</label>
          <input
            id="business-email"
            type="email"
            maxLength={EMAIL_MAX}
            value={form.publicEmail}
            onChange={e => set('publicEmail', e.target.value)}
          />
          <label htmlFor="business-instagram">Instagram</label>
          <input
            id="business-instagram"
            maxLength={SOCIAL_MAX}
            value={form.instagram}
            onChange={e => set('instagram', e.target.value)}
          />
          <label htmlFor="business-facebook">Facebook</label>
          <input
            id="business-facebook"
            maxLength={SOCIAL_MAX}
            value={form.facebook}
            onChange={e => set('facebook', e.target.value)}
          />
          <fieldset>
            <legend>How you work</legend>
            {modes.map(mode => (
              <label key={mode} className="auth-checkbox">
                <input
                  type="checkbox"
                  checked={form.deliveryModes.includes(mode)}
                  onChange={e =>
                    set(
                      'deliveryModes',
                      e.target.checked
                        ? [...form.deliveryModes, mode]
                        : form.deliveryModes.filter(value => value !== mode),
                    )
                  }
                />{' '}
                {mode}
              </label>
            ))}
          </fieldset>
          <label htmlFor="business-areas">Areas covered</label>
          <textarea
            id="business-areas"
            maxLength={AREAS_MAX}
            value={form.areasCovered}
            onChange={e => set('areasCovered', e.target.value)}
          />
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save business details'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </form>
      )}
      <p className="muted">
        Directory selection does not establish insurance cover. Treatments, team members and enhanced listing payments
        will appear after their CRM and website contracts are verified.
      </p>
    </div>
  );
}
