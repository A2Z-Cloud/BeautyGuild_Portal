import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Camera, CheckCircle2, Image as ImageIcon, UploadCloud, X } from 'lucide-react';
import { PageHeading } from './UiParts.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import { ABOUT_MAX, AREAS_MAX, EMAIL_MAX, NAME_MAX, NAME_MIN, SOCIAL_MAX } from './businessListingRules.js';
import {
  businessRedirect,
  isListingEnhanced,
  listingLevelText,
  listingProblem,
  saveErrorMessage,
  shouldLoadBusinesses,
  withCreatedListing,
} from './myBusinessState.js';
import { fileToBase64, GALLERY_MAX, imageFileProblem, WEBSITE_MEDIA_ACCEPT } from './websiteMediaUpload.js';
import './websiteMediaUpload.css';

const idleMediaState = { preview: '', status: 'idle', error: '' };
const busyStatus = new Set(['uploading', 'removing']);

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
  const [media, setMedia] = useState({});
  const mediaFor = id => media[id] || { logo: idleMediaState, gallery: idleMediaState };
  function patchMedia(id, key, patch) {
    setMedia(old => {
      const current = old[id] || { logo: idleMediaState, gallery: idleMediaState };
      return { ...old, [id]: { ...current, [key]: { ...current[key], ...patch } } };
    });
  }
  // updater is either a patch object or (listing) => patch, the same shape setState callers already use elsewhere.
  function patchListing(id, updater) {
    setState(old => ({
      ...old,
      listings: old.listings.map(l =>
        String(l.id) === String(id) ? { ...l, ...(typeof updater === 'function' ? updater(l) : updater) } : l,
      ),
    }));
  }
  async function pickLogo(listingId, file) {
    const problem = imageFileProblem(file);
    if (problem) {
      patchMedia(listingId, 'logo', { preview: '', status: 'error', error: problem });
      return;
    }
    const preview = URL.createObjectURL(file);
    patchMedia(listingId, 'logo', { preview, status: 'uploading', error: '' });
    try {
      const dataBase64 = await fileToBase64(file);
      const result = await portalApi.uploadWebsiteMedia('listing_logo', {
        listingId,
        fileName: file.name,
        mimeType: file.type,
        dataBase64,
      });
      if (!result?.url) throw new Error('The upload did not return an image.');
      patchListing(listingId, { logoUrl: result.url });
      patchMedia(listingId, 'logo', { preview, status: 'done', error: '' });
    } catch (e) {
      URL.revokeObjectURL(preview);
      patchMedia(listingId, 'logo', {
        preview: '',
        status: 'error',
        error: e.message || 'Upload failed. Please try again.',
      });
    }
  }
  async function removeLogo(listingId) {
    if (busyStatus.has(mediaFor(listingId).logo.status)) return;
    patchMedia(listingId, 'logo', { status: 'removing', error: '' });
    try {
      await portalApi.removeWebsiteMedia('listing_logo', { listingId });
      patchListing(listingId, { logoUrl: null });
      patchMedia(listingId, 'logo', { preview: '', status: 'idle', error: '' });
    } catch (e) {
      patchMedia(listingId, 'logo', { status: 'error', error: e.message || 'Could not remove the logo.' });
    }
  }
  async function pickGalleryPhoto(listingId, file) {
    const problem = imageFileProblem(file);
    if (problem) {
      patchMedia(listingId, 'gallery', { status: 'error', error: problem });
      return;
    }
    patchMedia(listingId, 'gallery', { status: 'uploading', error: '' });
    try {
      const dataBase64 = await fileToBase64(file);
      const result = await portalApi.uploadWebsiteMedia('listing_gallery', {
        listingId,
        fileName: file.name,
        mimeType: file.type,
        dataBase64,
      });
      if (!result?.url || result.mediaId == null) throw new Error('The upload did not return an image.');
      patchListing(listingId, l => ({ gallery: [...(l.gallery || []), { mediaId: result.mediaId, url: result.url }] }));
      patchMedia(listingId, 'gallery', { status: 'done', error: '' });
    } catch (e) {
      patchMedia(listingId, 'gallery', { status: 'error', error: e.message || 'Upload failed. Please try again.' });
    }
  }
  async function removeGalleryPhoto(listingId, mediaId) {
    if (busyStatus.has(mediaFor(listingId).gallery.status)) return;
    patchMedia(listingId, 'gallery', { status: 'removing', error: '' });
    try {
      await portalApi.removeWebsiteMedia('listing_gallery', { listingId, mediaId });
      patchListing(listingId, l => ({ gallery: (l.gallery || []).filter(g => g.mediaId !== mediaId) }));
      patchMedia(listingId, 'gallery', { status: 'idle', error: '' });
    } catch (e) {
      patchMedia(listingId, 'gallery', { status: 'error', error: e.message || 'Could not remove the photo.' });
    }
  }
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
        <section className="surface padded business-card" key={listing.id}>
          <div className="business-card-head">
            <h2>{listing.name}</h2>
            <span className="status">{listingLevelText(listing)}</span>
          </div>
          {listing.staffUnpublished && <p className="muted">The Guild has unpublished this listing.</p>}
          <dl className="detail-list">
            {listing.deliveryModes?.length > 0 && (
              <div>
                <dt>How you work</dt>
                <dd>{listing.deliveryModes.join(', ')}</dd>
              </div>
            )}
            {listing.areasCovered && (
              <div>
                <dt>Areas covered</dt>
                <dd>{listing.areasCovered}</dd>
              </div>
            )}
            {listing.publicEmail && (
              <div>
                <dt>Public email</dt>
                <dd>{listing.publicEmail}</dd>
              </div>
            )}
          </dl>
          {INTEGRATIONS.websiteMedia && (
            <>
              <div className="website-media-item">
                <div className="website-media-preview">
                  {mediaFor(listing.id).logo.preview || listing.logoUrl ? (
                    <img src={mediaFor(listing.id).logo.preview || listing.logoUrl} alt={listing.name + ' logo'} />
                  ) : (
                    <div className="website-media-placeholder">
                      <ImageIcon size={28} aria-hidden="true" />
                      <span>No logo uploaded</span>
                    </div>
                  )}
                </div>
                <div className="website-media-controls">
                  <h4>Business logo</h4>
                  <div className="website-media-upload-row">
                    <label className="website-media-file-picker">
                      <Camera size={16} aria-hidden="true" />
                      <span>{listing.logoUrl ? 'Change logo' : 'Upload logo'}</span>
                      <input
                        type="file"
                        accept={WEBSITE_MEDIA_ACCEPT}
                        disabled={busyStatus.has(mediaFor(listing.id).logo.status)}
                        onChange={e => {
                          const file = e.target.files?.[0] || null;
                          e.target.value = '';
                          if (file) pickLogo(listing.id, file);
                        }}
                      />
                    </label>
                    {listing.logoUrl && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyStatus.has(mediaFor(listing.id).logo.status)}
                        onClick={() => removeLogo(listing.id)}
                      >
                        Remove logo
                      </button>
                    )}
                  </div>
                  {mediaFor(listing.id).logo.status === 'uploading' && (
                    <span className="website-media-success" role="status">
                      <UploadCloud size={15} aria-hidden="true" /> Uploading…
                    </span>
                  )}
                  {mediaFor(listing.id).logo.status === 'done' && (
                    <span className="website-media-success" role="status">
                      <CheckCircle2 size={15} aria-hidden="true" /> Logo updated.
                    </span>
                  )}
                  {mediaFor(listing.id).logo.error && (
                    <span className="website-media-error" role="alert">
                      {mediaFor(listing.id).logo.error}
                    </span>
                  )}
                  <small className="muted">PNG, JPEG or WEBP, under 8MB.</small>
                </div>
              </div>
              <div className="website-media-item">
                <div className="website-media-controls" style={{ gridColumn: '1 / -1' }}>
                  <h4>
                    Gallery photos ({(listing.gallery || []).length} of {GALLERY_MAX})
                  </h4>
                  {isListingEnhanced(listing) ? (
                    <>
                      {(listing.gallery || []).length < GALLERY_MAX && (
                        <label className="website-media-file-picker">
                          <Camera size={16} aria-hidden="true" />
                          <span>Add gallery photo</span>
                          <input
                            type="file"
                            accept={WEBSITE_MEDIA_ACCEPT}
                            disabled={busyStatus.has(mediaFor(listing.id).gallery.status)}
                            onChange={e => {
                              const file = e.target.files?.[0] || null;
                              e.target.value = '';
                              if (file) pickGalleryPhoto(listing.id, file);
                            }}
                          />
                        </label>
                      )}
                      <div className="website-media-gallery">
                        {(listing.gallery || []).map(item => (
                          <div className="website-media-gallery-item" key={item.mediaId}>
                            {item.url && <img src={item.url} alt="Gallery" />}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              aria-label="Remove gallery photo"
                              disabled={busyStatus.has(mediaFor(listing.id).gallery.status)}
                              onClick={() => removeGalleryPhoto(listing.id, item.mediaId)}
                            >
                              <X size={12} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <small className="muted">Upgrade to Enhanced to add gallery photos.</small>
                  )}
                  {mediaFor(listing.id).gallery.status === 'uploading' && (
                    <span className="website-media-success" role="status">
                      <UploadCloud size={15} aria-hidden="true" /> Uploading…
                    </span>
                  )}
                  {mediaFor(listing.id).gallery.error && (
                    <span className="website-media-error" role="alert">
                      {mediaFor(listing.id).gallery.error}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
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
        <form className="surface padded business-form" onSubmit={save}>
          <h2>{editing === 'new' ? 'Add a business' : 'Edit business details'}</h2>
          <div className="fields-grid">
            <div className="field field-wide">
              <label htmlFor="business-name">Business name</label>
              <input
                id="business-name"
                required
                minLength={NAME_MIN}
                maxLength={NAME_MAX}
                value={form.name}
                onChange={e => set('name', e.target.value)}
              />
            </div>
            <div className="field field-wide">
              <label htmlFor="business-about">About your business</label>
              <textarea
                id="business-about"
                rows={4}
                maxLength={ABOUT_MAX}
                value={form.about}
                onChange={e => set('about', e.target.value)}
              />
              <small className="muted">
                {form.about.length} of {ABOUT_MAX} characters
              </small>
            </div>
            <div className="field field-wide">
              <label htmlFor="business-email">Public email</label>
              <input
                id="business-email"
                type="email"
                maxLength={EMAIL_MAX}
                value={form.publicEmail}
                onChange={e => set('publicEmail', e.target.value)}
              />
              <small className="muted">The address customers see on your listing.</small>
            </div>
            <div className="field">
              <label htmlFor="business-instagram">Instagram</label>
              <input
                id="business-instagram"
                maxLength={SOCIAL_MAX}
                value={form.instagram}
                onChange={e => set('instagram', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="business-facebook">Facebook</label>
              <input
                id="business-facebook"
                maxLength={SOCIAL_MAX}
                value={form.facebook}
                onChange={e => set('facebook', e.target.value)}
              />
            </div>
            <fieldset className="field field-wide">
              <legend>How you work</legend>
              <div className="multi-grid">
                {modes.map(mode => {
                  const checked = form.deliveryModes.includes(mode);
                  return (
                    <label key={mode} className={'radio-choice' + (checked ? ' selected' : '')}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={e =>
                          set(
                            'deliveryModes',
                            e.target.checked
                              ? [...form.deliveryModes, mode]
                              : form.deliveryModes.filter(value => value !== mode),
                          )
                        }
                      />
                      <span>{mode}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="field field-wide">
              <label htmlFor="business-areas">Areas covered</label>
              <textarea
                id="business-areas"
                rows={3}
                maxLength={AREAS_MAX}
                value={form.areasCovered}
                onChange={e => set('areasCovered', e.target.value)}
              />
            </div>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save business details'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <p className="muted">
        Directory selection does not establish insurance cover. Treatments, team members and enhanced listing payments
        will appear after their CRM and website contracts are verified.
      </p>
    </div>
  );
}
