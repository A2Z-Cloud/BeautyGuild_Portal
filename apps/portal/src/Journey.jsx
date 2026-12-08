import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CreditCard, FileText, LockKeyhole, MapPin, Save, ShieldAlert } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { JOURNEYS, accreditationCountryOption, countryOption } from './JourneyConfig.js';
import { rememberRecentApplication } from './recentApplications.js';
import { Field, Notice, PageHeading, Stages } from './UiParts.jsx';
import { isUkCentre, isUkContact, resolveFields, COPY_HOME_MAP, DECLARATIONS_WARNING } from './accreditationInputs.js';
import { LEGAL } from './legal.js';
import { PolicyDocuments } from './LegalLinks.jsx';
import { validate } from './logic.mjs';
import { usePreviewState } from './journeys/previewState.jsx';
import AddressLookup from './components/AddressLookup.jsx';
import LocationConfirm from './components/LocationConfirm.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import { nameFromAccount, prefillFor } from './prefill.js';
import { isLocked } from './fieldLock.js';
import { needsAccountFirst, accountFirstPath } from './accountGate.js';

// Accreditation only: the fields a postcode lookup fills in, hidden behind a "look up my address" view until
// either the lookup can't find it (the applicant asks for manual entry) or the country isn't the UK, where
// there is no postcode lookup to offer in the first place.
const ADDRESS_BLOCK_SIBLINGS = {
  postcode: ['address1', 'address2', 'address3', 'town', 'county'],
  centrePostcode: ['centreAddress1', 'centreAddress2', 'centreAddress3', 'centreTown', 'centreCounty'],
};
// County/postcode read oddly for a non-UK address; accreditation uses the more general names there instead.
const NON_UK_FIELD_LABELS = {
  county: 'State/Province/Region',
  centreCounty: 'State/Province/Region',
  postcode: 'Postal/Zip code',
  centrePostcode: 'Postal/Zip code',
};
const reviewValue = (f, value, values = {}) =>
  f.type === 'courses'
    ? [
        value.length ? value.length + (value.length === 1 ? ' course selected' : ' courses selected') : '',
        values.otherCourse ? 'Other: ' + values.otherCourse : '',
      ]
        .filter(Boolean)
        .join('. ')
    : f.type === 'radio' && f.options
      ? f.options.find(o => o.value === value)?.label || value
      : Array.isArray(value)
        ? value
            .map(x =>
              typeof x === 'object'
                ? [x.type, x.firstName, x.surname || x.lastName, x.email && '(' + x.email + ')']
                    .filter(Boolean)
                    .join(' ')
                : x,
            )
            .join(', ')
        : String(value);
function ReviewDetails({ steps, values, kind, onEdit }) {
  const all = steps.flatMap(s => s.fields).filter(f => !f.when || f.when(values));
  const entries = all.filter(
    f =>
      f.type !== 'checkbox' &&
      values[f.name] !== undefined &&
      values[f.name] !== '' &&
      values[f.name] !== false &&
      !(Array.isArray(values[f.name]) && !values[f.name].length && !(f.otherName && values[f.otherName])),
  );
  const concern =
    kind === 'insurance' &&
    ([1, 2, 3, 4, 5].some(i => values['insDecl' + i] === 'yes') || [6, 7].some(i => values['insDecl' + i] === 'no'));
  return (
    <div className="review-box">
      <div className="review-head">
        <h3>Your answers</h3>
        <span>Not yet submitted</span>
      </div>
      {kind === 'membership' && (
        <Notice title="Membership and fees">
          Your membership type, joining fee, optional cover and any monthly instalments will be confirmed by the Guild.
          No price has been calculated yet.
        </Notice>
      )}
      {kind === 'insurance' && (
        <Notice title="Insurance quotation not yet calculated">
          Your cover choices and declarations are shown here for review only. No quote has been calculated and no cover
          is in place.
        </Notice>
      )}
      {concern && (
        <div className="classification">
          <strong>Manual review may be required</strong>
          <small>
            You answered yes to one of the declarations. The Guild's insurance team may need to review your application
            before offering cover.
          </small>
        </div>
      )}
      {kind === 'insurance' && <PolicyDocuments values={values} />}
      {onEdit ? (
        steps.map((step, position) => {
          const rows = entries.filter(f => step.fields.includes(f));
          if (!rows.length) return null;
          return (
            <section className="review-section" key={step.id}>
              <div className="review-section-head">
                <h4>{step.title}</h4>
                <button type="button" className="text-button" onClick={() => onEdit(position)}>
                  Edit
                </button>
              </div>
              <dl className="review-list">
                {rows.map(f => (
                  <div key={f.name}>
                    <dt>{f.label}</dt>
                    <dd>{reviewValue(f, values[f.name], values)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })
      ) : (
        <dl className="review-list">
          {entries.map(f => (
            <div key={f.name}>
              <dt>{f.label}</dt>
              <dd>{reviewValue(f, values[f.name], values)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="review-docs">
        <h3>
          <FileText size={18} /> Information and documents
        </h3>
        <div className="doc-list">
          <a href={LEGAL.terms.href} target="_blank" rel="noopener noreferrer">
            {LEGAL.terms.label} <ArrowRight size={15} />
          </a>
          <a href={LEGAL.privacy.href} target="_blank" rel="noopener noreferrer">
            {LEGAL.privacy.label} <ArrowRight size={15} />
          </a>
          <a href={LEGAL.ethics.href} target="_blank" rel="noopener noreferrer">
            {LEGAL.ethics.label} <ArrowRight size={15} />
          </a>
          {kind !== 'membership' && kind !== 'accreditation' && (
            <a href={LEGAL.treatments.href} target="_blank" rel="noopener noreferrer">
              {LEGAL.treatments.label} <ArrowRight size={15} />
            </a>
          )}
          <span>Your policy documents will be available here once your application is complete.</span>
        </div>
      </div>
    </div>
  );
}
function SubmittedCard({ result, payable }) {
  return (
    <section className="journey-card submitted-card" role="status">
      <h2>Your application has been submitted</h2>
      <p>
        Thank you. Your {result.international ? 'international ' : ''}accreditation application
        {result.schoolName ? ' for ' + result.schoolName : ''} is now waiting for payment.
      </p>
      {payable ? (
        <Link className="btn btn-primary" to={'/pay/accreditation/' + encodeURIComponent(result.id)}>
          Continue to payment <ArrowRight size={16} />
        </Link>
      ) : (
        <p>Online payment is not available yet. The Guild will contact you about payment.</p>
      )}
      <p>
        <Link className="text-button" to="/records">
          View my records
        </Link>
      </p>
    </section>
  );
}
// Accreditation never creates a Contact on save (project decision 2026-10-18, docs/api-contracts/crm-drafts.md) -
// unlike membership/insurance, which do. A verified sign-in with no existing Guild Contact gets this instead of
// the generic save/submit failure message, so it's clear what to do next rather than looking like a bug.
const NO_GUILD_CONTACT_MESSAGE =
  'We could not find a Guild record for your email address. Please join the Guild or start an insurance application first, then come back to finish your accreditation application.';
function CheckpointNotice({ kind }) {
  return (
    <div className="journey-checkpoint">
      <div>
        <LockKeyhole size={26} />
        <h3>Account checkpoint</h3>
        <p>Create an account or sign in to continue with your application.</p>
      </div>
      <div className="checkpoint-steps">
        <span>1. Review</span>
        <ArrowRight size={14} />
        <span>2. Account</span>
        <ArrowRight size={14} />
        <span>3. {kind === 'insurance' ? 'Cover decision and payment' : 'Payment or submission'}</span>
      </div>
    </div>
  );
}
export function Journey({ kind }) {
  const navigate = useNavigate();
  const config = JOURNEYS[kind];
  const {
    answers,
    steps: storedSteps,
    draftMeta,
    setDraft,
    setAnswer,
    setJourneyStep,
    clearAnswers,
  } = usePreviewState();
  const values = answers[kind] || {};
  const live = INTEGRATIONS.crmDrafts && (kind !== 'accreditation' || INTEGRATIONS.crmAccreditation);
  const visible = useMemo(() => config.steps.filter(step => !step.when || step.when(values)), [config, values]);
  const index = Math.min(storedSteps[kind] || 0, visible.length - 1);
  const current = visible[index];
  const last = index === visible.length - 1;
  const [errors, setErrors] = useState({});
  // Set by an Edit button on the review step, so the next button there brings the person back to the review.
  const [returnToReview, setReturnToReview] = useState(false);
  const [manualAddress, setManualAddress] = useState({});
  // null until known. The account checkpoint is only for visitors who are not signed in.
  const [signedIn, setSignedIn] = useState(null),
    [accountEmail, setAccountEmail] = useState(''),
    [accountName, setAccountName] = useState(null);
  useEffect(() => {
    let alive = true;
    portalApi
      .getIdentity()
      .then(user => {
        if (!alive) return;
        setSignedIn(true);
        setAccountEmail(user?.email || '');
        setAccountName({ firstName: user?.firstName || '', lastName: user?.lastName || '' });
        // The application is made in the signed-in account's name, so its email is the account's.
        if (kind === 'accreditation' && user?.email) setAnswer(kind, 'email', user.email);
      })
      .catch(() => alive && setSignedIn(false));
    return () => {
      alive = false;
    };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false),
    [saveStatus, setSaveStatus] = useState(''),
    [submitted, setSubmitted] = useState(null);
  // A new accreditation application starts today, for a UK applicant and centre (most common case; either can be
  // changed, which also switches that address off the UK postcode-lookup view onto plain manual fields).
  useEffect(() => {
    if (kind !== 'accreditation') return;
    if (!values.contactCountry) setAnswer(kind, 'contactCountry', 'United Kingdom');
    if (!values.country) setAnswer(kind, 'country', 'United Kingdom');
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  async function saveDraft() {
    if (!live) {
      checkpoint('save');
      return;
    }
    if (saving) return;
    setSaving(true);
    setSaveStatus('');
    try {
      const old = draftMeta[kind],
        service = kind === 'membership' && values.insuranceWanted === 'yes' ? 'combined' : kind;
      const journeyId = old?.journeyId || crypto.randomUUID();
      if (!old?.journeyId) setDraft(kind, { journeyId, service, revision: 0 });
      const payload = {
        service,
        journeyId,
        step: index,
        answers:
          service === 'combined'
            ? {
                membership: values,
                insurance: {
                  insuranceWanted: values.insuranceWanted,
                  liability: values.liability,
                  professional: values.professional,
                  contents: values.contents,
                  coverNotes: values.coverNotes,
                },
              }
            : values,
        ...(old ? { revision: old.revision } : {}),
        ...(old?.related ? { related: old.related } : {}),
      };
      const next =
        old?.id && old.service === service
          ? await portalApi.updateDraft(service, old.id, payload)
          : await portalApi.createDraft(payload);
      if (kind === 'accreditation')
        rememberRecentApplication(next.id, undefined, undefined, undefined, {
          related: next.related,
          courseIds: values.courseIds,
        });
      setDraft(kind, {
        id: next.id,
        revision: next.revision,
        journeyId: next.journeyId,
        service,
        ...(next.related ? { related: next.related } : {}),
      });
      setSaveStatus('Your application has been saved. You can finish it later from Saved applications.');
    } catch (e) {
      if (e.status === 401 || e.code === 'NOT_AUTHENTICATED') {
        checkpoint('save');
        return;
      }
      setSaveStatus(
        e.code === 'REVISION_CONFLICT'
          ? 'This application has changed elsewhere. Please reload the page before saving.'
          : e.code === 'CONTACT_UNLINKED'
            ? NO_GUILD_CONTACT_MESSAGE
            : 'We could not save your application. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }
  // Fill in what the Guild already holds about the member, once, without overwriting anything they have typed.
  const [prefilled, setPrefilled] = useState(false),
    [detailsDone, setDetailsDone] = useState(!INTEGRATIONS.crmRecords);
  useEffect(() => {
    if (!INTEGRATIONS.crmRecords) return undefined;
    let alive = true;
    portalApi
      .getMyDetails()
      .then(details => {
        if (!alive) return;
        const filled = prefillFor(
          kind,
          details,
          config.steps.flatMap(s => s.fields),
          answers[kind] || {},
        );
        Object.entries(filled).forEach(([name, value]) => setAnswer(kind, name, value));
        if (Object.keys(filled).length) setPrefilled(true);
      })
      .catch(() => {})
      .finally(() => alive && setDetailsDone(true));
    return () => {
      alive = false;
    };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  // With no Guild Contact to fill the name from, an application uses the name on the sign-in (the Join page already does).
  useEffect(() => {
    if (kind !== 'accreditation' || !detailsDone || !accountName) return;
    Object.entries(nameFromAccount(values, accountName)).forEach(([name, value]) => setAnswer(kind, name, value));
  }, [detailsDone, accountName]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (name, value) => {
    setAnswer(kind, name, value);
    setErrors(previous => ({ ...previous, [name]: undefined }));
  };
  const move = position => {
    setJourneyStep(kind, position);
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const checkpoint = intent =>
    navigate('/account/checkpoint?returnTo=' + encodeURIComponent('/' + kind + '/new') + '&intent=' + intent);
  async function submit() {
    if (saving) return;
    setSaving(true);
    setSaveStatus('');
    try {
      const old = draftMeta[kind];
      const result = await portalApi.submitAccreditation({
        journeyId: old?.journeyId || crypto.randomUUID(),
        step: index,
        answers: values,
        ...(old?.id ? { id: old.id } : {}),
        ...(old?.related ? { related: old.related } : {}),
      });
      rememberRecentApplication(result?.id, undefined, undefined, undefined, {
        related: result?.related,
        courseIds: result?.courseIds,
      });
      clearAnswers(kind);
      // Straight to payment: the application is saved, so there is nothing more to confirm first.
      if (INTEGRATIONS.stripeCheckout && result?.id) {
        navigate('/pay/accreditation/' + encodeURIComponent(result.id));
        return;
      }
      setSubmitted(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      if (e.status === 401 || e.code === 'NOT_AUTHENTICATED') {
        checkpoint('complete');
        return;
      }
      // Our own validation wording (422 and 409) is safe to show; anything else gets a fixed message from the transport.
      setSaveStatus(
        e.code === 'CONTACT_UNLINKED'
          ? NO_GUILD_CONTACT_MESSAGE
          : e.status === 422 || e.status === 409
            ? e.message
            : 'We could not submit your application. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }
  const next = () => {
    const errors = validate(resolveFields(current.fields, values), values);
    setErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById('journey-fields')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (last) {
      if (kind === 'accreditation' && live) submit();
      else checkpoint('complete');
      return;
    }
    if (returnToReview) {
      setReturnToReview(false);
      move(visible.length - 1);
      return;
    }
    move(index + 1);
  };
  const addressBindings =
    kind === 'membership'
      ? {
          postcode: {
            line1: 'address1',
            line2: 'address2',
            town: 'town',
            county: 'county',
            postcode: 'postcode',
            country: 'country',
          },
        }
      : kind === 'accreditation'
        ? {
            postcode: {
              line1: 'address1',
              line2: 'address2',
              line3: 'address3',
              town: 'town',
              county: 'county',
              postcode: 'postcode',
              country: 'contactCountry',
            },
            centrePostcode: {
              line1: 'centreAddress1',
              line2: 'centreAddress2',
              line3: 'centreAddress3',
              town: 'centreTown',
              county: 'centreCounty',
              postcode: 'centrePostcode',
              country: 'country',
            },
          }
        : {
            insPremPostcode: {
              line1: 'insPremL1',
              town: 'insPremTown',
              county: 'insPremCounty',
              postcode: 'insPremPostcode',
            },
          };
  // Fills the training centre's address and contact details from the applicant's own, without touching anything they leave blank.
  const copyHome = () => {
    for (const [from, to] of Object.entries(COPY_HOME_MAP)) {
      const v = values[from];
      if (typeof v === 'string' && v.trim()) update(to, v);
    }
  };
  const applyAddress = (key, address) => {
    const map = addressBindings[key];
    if (!map) return;
    // Show every address line once one is chosen, so the person can check and change it.
    if (kind === 'accreditation') setManualAddress(m => ({ ...m, [key]: true }));
    for (const [from, to] of Object.entries(map)) {
      const source =
        from === 'line1'
          ? 'addressLine1'
          : from === 'line2'
            ? 'addressLine2'
            : from === 'line3'
              ? 'addressLine3'
              : from;
      const resolved =
        from === 'country'
          ? kind === 'accreditation'
            ? accreditationCountryOption(address.country)
            : countryOption(address.country)
          : address[source];
      if (resolved && typeof resolved === 'string') update(to, resolved);
      if (from === 'country' && resolved === 'Other' && address.country) update(to + 'Other', address.country);
    }
  };
  // Postcode lookup is a UK-only convenience, and accreditation (unlike the other journeys) takes non-UK
  // applicants and centres: the lookup view only applies there, and only for a UK country, until the applicant
  // asks to enter the address manually instead (manualAddress), after which it stays as plain fields.
  const isLookupMode = fieldName => {
    if (kind !== 'accreditation' || !ADDRESS_BLOCK_SIBLINGS[fieldName]) return false;
    if (manualAddress[fieldName]) return false;
    return fieldName === 'postcode' ? isUkContact(values) : isUkCentre(values);
  };
  const hiddenInLookupMode = new Set(
    Object.keys(ADDRESS_BLOCK_SIBLINGS).flatMap(key => (isLookupMode(key) ? ADDRESS_BLOCK_SIBLINGS[key] : [])),
  );
  if (needsAccountFirst({ kind, live, signedIn })) return <Navigate to={accountFirstPath(kind)} replace />;
  if (submitted)
    return (
      <div className="page journey-page">
        <PageHeading eyebrow={config.kicker} title="Application submitted" />
        <SubmittedCard result={submitted} payable={INTEGRATIONS.stripeCheckout} />
      </div>
    );
  const mayNeedLocation = ['contact-address', 'centre', 'about', 'contents', 'details'].includes(current.id);
  // The postcode-lookup hint only makes sense for a UK address; accreditation also takes non-UK applicants and centres.
  const stepAddressCountryIsUk =
    kind === 'accreditation' && current.id === 'contact-address'
      ? isUkContact(values)
      : kind === 'accreditation' && current.id === 'centre'
        ? isUkCentre(values)
        : true;
  return (
    <div className="page journey-page">
      <Link className="back-link" to={'/' + kind}>
        <ArrowLeft size={17} /> Back to {config.title.toLowerCase()}
      </Link>
      <PageHeading
        eyebrow={kind === 'accreditation' ? undefined : config.kicker}
        title={config.title + ' application'}
        description={kind === 'accreditation' ? undefined : config.intro}
      >
        <span className="journey-counter">
          Step {index + 1} of {visible.length}
        </span>
      </PageHeading>
      {prefilled && (
        <p className="muted journey-prefill-note" role="status">
          We have filled in the details the Guild already holds for you. Please check them and change anything that is
          out of date.
        </p>
      )}
      {/* Accreditation says this in the side panel, so it is not repeated above every step. */}
      {kind !== 'accreditation' && (
        <Notice title={live ? 'Save your application' : 'Applications are opening soon'}>
          {live
            ? 'Saving keeps your answers so you can finish later. It does not submit your application or take payment.'
            : 'You can complete this form to see the questions, but your answers are not submitted or saved, and nothing is charged.'}
        </Notice>
      )}
      <div className="journey-shell">
        <section className="journey-card">
          <Stages steps={visible} current={index} />
          <div className="journey-body" id="journey-fields">
            <span className="eyebrow">STEP {String(index + 1).padStart(2, '0')}</span>
            <h2>{current.title}</h2>
            {current.description && <p className="journey-intro">{current.description}</p>}
            {last ? (
              <>
                <ReviewDetails
                  steps={visible}
                  values={values}
                  kind={kind}
                  onEdit={
                    kind === 'accreditation'
                      ? position => {
                          setReturnToReview(true);
                          move(position);
                        }
                      : undefined
                  }
                />
                {signedIn === false && <CheckpointNotice kind={kind} />}
                {signedIn && (
                  <p className="muted" role="status">
                    You are signed in. Check your answers, then continue.
                  </p>
                )}
              </>
            ) : (
              <>
                {mayNeedLocation && stepAddressCountryIsUk && (
                  <div className="address-hint">
                    <MapPin size={17} />
                    <span>
                      {INTEGRATIONS.address
                        ? 'Enter your postcode and choose Find address, or type your address yourself.'
                        : 'Address fields can be entered manually in this preview. Live postcode/address suggestions will use the Loqate backend.'}
                    </span>
                  </div>
                )}
                <div className="fields-grid">
                  {resolveFields(current.fields, values).map(f => {
                    if (hiddenInLookupMode.has(f.name)) return null;
                    if (f.type === 'location')
                      return (
                        <div key={f.name} className="location-field">
                          <LocationConfirm values={values} onChange={update} />
                        </div>
                      );
                    if (f.type === 'copyHome')
                      return (
                        <div key={f.name} className="copy-home">
                          <button type="button" className="btn btn-secondary" onClick={copyHome}>
                            Copy my address and contact details
                          </button>
                          <small>
                            Fills in the centre address, mobile, telephone and email from your own details. You can
                            change anything afterwards.
                          </small>
                        </div>
                      );
                    const lookup = isLookupMode(f.name);
                    const nonUkLabel =
                      kind === 'accreditation' && !stepAddressCountryIsUk && NON_UK_FIELD_LABELS[f.name];
                    return (
                      <React.Fragment key={f.name}>
                        <Field
                          field={
                            lookup
                              ? {
                                  ...f,
                                  label: 'Postcode or start typing your address',
                                  placeholder: 'e.g. AB1 2CD, or start typing your address',
                                  hint: undefined,
                                }
                              : nonUkLabel
                                ? { ...f, label: nonUkLabel, hint: undefined }
                                : f
                          }
                          value={values[f.name]}
                          locked={isLocked(f, values[f.name], accountEmail)}
                          onChange={update}
                          error={errors[f.name]}
                          values={values}
                        />
                        {INTEGRATIONS.address && addressBindings[f.name] && (kind !== 'accreditation' || lookup) && (
                          <AddressLookup
                            query={values[f.name] || ''}
                            onSelect={address => applyAddress(f.name, address)}
                          />
                        )}
                        {lookup && (
                          <p className="address-manual-toggle">
                            Can&rsquo;t find the address?{' '}
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => setManualAddress(m => ({ ...m, [f.name]: true }))}
                            >
                              Enter address manually
                            </button>
                          </p>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
                {kind === 'accreditation' &&
                  current.id === 'declarations' &&
                  ['qualifiedSixMonths', 'teachingQualification', 'evidenceAvailable'].some(
                    n => values[n] === 'no',
                  ) && <Notice title="All declarations are needed">{DECLARATIONS_WARNING}</Notice>}
              </>
            )}
            {last && saveStatus && (
              <Notice
                title={kind === 'accreditation' ? 'We could not save your application' : 'Application not submitted'}
              >
                {saveStatus}
              </Notice>
            )}
            <div className="journey-footer">
              <div className="journey-footer-left">
                {index > 0 ? (
                  <button type="button" className="btn btn-secondary" onClick={() => move(index - 1)}>
                    <ArrowLeft size={16} /> Previous
                  </button>
                ) : (
                  <span className="muted">Fields marked * are required</span>
                )}
              </div>
              <button type="button" className="btn btn-primary" disabled={saving && last} onClick={next}>
                {last
                  ? kind === 'accreditation' && live
                    ? saving
                      ? 'Saving…'
                      : INTEGRATIONS.stripeCheckout
                        ? 'Continue to payment'
                        : 'Save application'
                    : 'Continue to account'
                  : returnToReview
                    ? 'Back to review'
                    : 'Continue'}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
        <aside className="journey-aside">
          <div className="aside-card">
            <span className="eyebrow">YOUR PROGRESS</span>
            <div className="progress-track">
              <div style={{ width: Math.round(((index + 1) / visible.length) * 100) + '%' }} />
            </div>
            <strong>{Math.round(((index + 1) / visible.length) * 100)}% through this journey</strong>
            <p>
              {live
                ? signedIn
                  ? 'Your answers are kept in this browser while you work. Choose "Save my application" to keep them for later.'
                  : 'Your answers are kept in this browser while you work. Sign in and choose "Save my application" to keep them for later.'
                : 'Your answers stay in this browser tab only. They are not saved or submitted.'}
            </p>
          </div>
          <div className="aside-card muted-card">
            <LockKeyhole size={22} />
            <h3>Save and finish later</h3>
            <p>
              {live
                ? signedIn
                  ? 'Save your application at any point and finish it later from Saved applications.'
                  : 'Sign in to save your application and finish it later.'
                : 'You will soon be able to save your application and come back to it later. This is not available yet.'}
            </p>
            <button type="button" className="text-button" disabled={saving} onClick={saveDraft}>
              <Save size={15} />
              {saving ? 'Saving…' : live ? 'Save my application' : 'Create an account or sign in'}
            </button>
            {saveStatus && <p role="status">{saveStatus}</p>}
          </div>
          <div className="aside-card">
            <CreditCard size={21} />
            <h3>Payment information</h3>
            <p>
              {INTEGRATIONS.stripeCheckout
                ? 'Your price is shown on the payment page, after you have signed in. You are not charged until you pay.'
                : 'Prices and payment are not available yet. You will not be charged.'}
            </p>
          </div>
          <button
            type="button"
            className="text-button restart-button"
            onClick={() => {
              clearAnswers(kind);
              setErrors({});
            }}
          >
            Clear my answers and start again
          </button>
          <div className="aside-help">
            <ShieldAlert size={18} />
            <span>Please do not enter card details or confidential information yet.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
