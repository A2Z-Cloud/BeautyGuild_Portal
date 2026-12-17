import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Camera, CheckCircle2, Image as ImageIcon, UploadCloud } from 'lucide-react';
import { PageHeading } from './UiParts.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import {
  activationFailure,
  registrationRedirect,
  registrationView,
  shouldLoadRegistration,
} from './registrationState.js';
import { fileToBase64, imageFileProblem, WEBSITE_MEDIA_ACCEPT } from './websiteMediaUpload.js';
import './websiteMediaUpload.css';

export default function MyRegistration() {
  const enabled = INTEGRATIONS.professionalRegister;
  const [state, setState] = useState({ loading: true, data: null, error: '', busy: false, reason: null });
  const [photo, setPhoto] = useState({ preview: '', status: 'idle', error: '' });
  // The photo is its own upload-and-save request (websiteMedia.js), separate from everything else on this page, so
  // only its own entry.photoUrl needs updating in state once it succeeds.
  const setPhotoUrl = photoUrl =>
    setState(old => (old.data ? { ...old, data: { ...old.data, entry: { ...old.data.entry, photoUrl } } } : old));
  async function pickPhoto(file) {
    const problem = imageFileProblem(file);
    if (problem) {
      setPhoto({ preview: '', status: 'error', error: problem });
      return;
    }
    const preview = URL.createObjectURL(file);
    setPhoto({ preview, status: 'uploading', error: '' });
    try {
      const dataBase64 = await fileToBase64(file);
      const result = await portalApi.uploadWebsiteMedia('register_photo', {
        fileName: file.name,
        mimeType: file.type,
        dataBase64,
      });
      if (!result?.url) throw new Error('The upload did not return an image.');
      setPhotoUrl(result.url);
      setPhoto({ preview, status: 'done', error: '' });
    } catch (e) {
      URL.revokeObjectURL(preview);
      setPhoto({ preview: '', status: 'error', error: e.message || 'Upload failed. Please try again.' });
    }
  }
  async function removePhoto() {
    if (photo.status === 'uploading' || photo.status === 'removing') return;
    setPhoto(old => ({ ...old, status: 'removing', error: '' }));
    try {
      await portalApi.removeWebsiteMedia('register_photo');
      setPhotoUrl(null);
      setPhoto({ preview: '', status: 'idle', error: '' });
    } catch (e) {
      setPhoto(old => ({ ...old, status: 'error', error: e.message || 'Could not remove the photo.' }));
    }
  }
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
      // The activate response already carries the entry just created or found (read by id, not CRM search), so it
      // shows straight away here - a /me reload right after would use that same search and, for the first few
      // minutes, see nothing yet, sending the member back to a bare "Activate" button despite having just succeeded.
      const { entry } = await portalApi.activateRegistration();
      setState(old => ({ ...old, data: { ...old.data, entry }, busy: false, error: '', reason: null }));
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
              {INTEGRATIONS.websiteMedia && (
                <div className="website-media-item">
                  <div className="website-media-preview">
                    {photo.preview || view.photoUrl ? (
                      <img src={photo.preview || view.photoUrl} alt="Your register photo" />
                    ) : (
                      <div className="website-media-placeholder">
                        <ImageIcon size={28} aria-hidden="true" />
                        <span>No photo uploaded</span>
                      </div>
                    )}
                  </div>
                  <div className="website-media-controls">
                    <h4>Register photo</h4>
                    <p>Shown on your public Guild register listing.</p>
                    <div className="website-media-upload-row">
                      <label className="website-media-file-picker">
                        <Camera size={16} aria-hidden="true" />
                        <span>{view.photoUrl ? 'Change photo' : 'Upload photo'}</span>
                        <input
                          type="file"
                          accept={WEBSITE_MEDIA_ACCEPT}
                          disabled={photo.status === 'uploading' || photo.status === 'removing'}
                          onChange={e => {
                            const file = e.target.files?.[0] || null;
                            e.target.value = '';
                            if (file) pickPhoto(file);
                          }}
                        />
                      </label>
                      {view.photoUrl && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={photo.status === 'uploading' || photo.status === 'removing'}
                          onClick={removePhoto}
                        >
                          Remove photo
                        </button>
                      )}
                    </div>
                    {photo.status === 'uploading' && (
                      <span className="website-media-success" role="status">
                        <UploadCloud size={15} aria-hidden="true" /> Uploading…
                      </span>
                    )}
                    {photo.status === 'done' && (
                      <span className="website-media-success" role="status">
                        <CheckCircle2 size={15} aria-hidden="true" /> Photo updated.
                      </span>
                    )}
                    {photo.error && (
                      <span className="website-media-error" role="alert">
                        {photo.error}
                      </span>
                    )}
                    <small className="muted">PNG, JPEG or WEBP, under 8MB.</small>
                  </div>
                </div>
              )}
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
