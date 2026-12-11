/* Staff Workspace Round 2, phase D (W9): the customer-tab sections for the staff routes built in G1 to G8. Each section loads when it is opened,
 * shows what the customer would see (read from the same code on the server), and offers the staff version of what the customer can do, always
 * with a reason. The controller and the renderers are plain logic with no DOM so the node tests run them; the DOM glue at the bottom reads form
 * values and calls the controller. Everything goes through window.BGStaffApi.call (the CRM function staff_api_call): see STAFF-API-ACTIONS-R2.md. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BGR2Sections = api;
})(this, function () {
  'use strict';
  const text = v => (v == null ? '' : String(v).trim());
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ID = /^\d{10,25}$/;
  const money = p => (Number.isFinite(Number(p)) ? '£' + (Number(p) / 100).toFixed(2) : '—');

  /* ---- The action table: one row per staff_api_call action this phase uses (also written up in STAFF-API-ACTIONS-R2.md) ---- */
  // `route` may hold :placeholders that the CRM function fills from body fields of the same name (each must be 10 to 25 digits).
  const ACTIONS = {
    contact_profile: { method: 'GET', route: '/staff/contact/profile', query: ['contactId'] },
    contact_profile_save: { method: 'POST', route: '/staff/contact/profile' },
    contact_stage: { method: 'GET', route: '/staff/contact/stage', query: ['contactId'] },
    renewals: { method: 'GET', route: '/staff/renewals', query: ['contactId'] },
    auto_renew_set: { method: 'POST', route: '/staff/renewals/auto-renew' },
    documents: { method: 'GET', route: '/staff/documents', query: ['contactId', 'kind', 'recordId', 'path'] },
    document_upload: { method: 'POST', route: '/staff/documents/upload' },
    account_status: { method: 'GET', route: '/staff/account', query: ['contactId'] },
    account_signup_email: { method: 'POST', route: '/staff/account/signup-email' },
    account_password_reset: { method: 'POST', route: '/staff/account/password-reset' },
    register: { method: 'GET', route: '/staff/register', query: ['contactId'] },
    register_listing_save: { method: 'POST', route: '/staff/register/listing' },
    register_unpublish: { method: 'POST', route: '/staff/register/unpublish' },
    register_republish: { method: 'POST', route: '/staff/register/republish' },
    register_enhanced: { method: 'POST', route: '/staff/register/enhanced' },
    register_retry_sync: { method: 'POST', route: '/staff/register/retry-sync' },
    tabs_load: { method: 'GET', route: '/staff/tabs', query: [] },
    tabs_save: { method: 'POST', route: '/staff/tabs' },
    staff_vouchers: { method: 'GET', route: '/staff/vouchers', query: ['contactId'] },
    staff_accreditation: { method: 'GET', route: '/staff/accreditation', query: ['contactId'] },
    school_list: { method: 'GET', route: '/staff/management/schools', query: ['contactId'] },
    school_venues: { method: 'GET', route: '/staff/management/schools/:schoolId/venues', query: ['contactId'] },
    school_venue_pin: { method: 'PUT', route: '/staff/management/schools/:schoolId/venues/:venueId/pin' },
    school_venue_contact: { method: 'PUT', route: '/staff/management/schools/:schoolId/venues/:venueId/public-contact' },
    payment_status: { method: 'GET', route: '/staff/payment-status', query: ['sessionId'] },
    address_find: { method: 'GET', route: '/staff/address/find', query: ['text', 'container'] },
    address_retrieve: { method: 'GET', route: '/staff/address/retrieve', query: ['id'] },
    school_pending: { method: 'GET', route: '/staff/schools/pending-verification', query: [] },
    school_verify: { method: 'POST', route: '/staff/schools/verify' },
  };

  /* ---- Request builders (pure) ---- */
  const need = (v, msg) => {
    if (!text(v)) throw new Error(msg);
    return text(v);
  };
  const reasonOf = v => need(v.reason, 'Say why this is being changed.');
  const bool = v => v === true || v === 'true' || v === 'on' || v === 'yes';
  const PREFS = ['email', 'sms', 'post', 'guildGazette', 'newsAndOffers'];

  // Only the groups that changed are sent, so an untouched name or email is never rewritten.
  function profileBody(contactId, values, loaded) {
    const d = (loaded && loaded.details) || {};
    const body = { contactId, reason: reasonOf(values) };
    const nameChanged = text(values.firstName) !== text(d.firstName) || text(values.lastName) !== text(d.lastName);
    if (nameChanged) body.name = { firstName: text(values.firstName), lastName: text(values.lastName) };
    if (text(values.email).toLowerCase() !== text(d.email).toLowerCase()) body.email = text(values.email);
    const keys = ['phone', 'mobile', 'addressLine1', 'addressLine2', 'addressLine3', 'town', 'county', 'postcode', 'country'];
    if (keys.some(k => text(values[k]) !== text(d[k]))) body.details = Object.fromEntries(keys.map(k => [k, text(values[k])]));
    const p = (loaded && loaded.preferences) || {};
    if (PREFS.some(k => bool(values['pref_' + k]) !== (p[k] === true))) body.preferences = Object.fromEntries(PREFS.map(k => [k, bool(values['pref_' + k])]));
    if (Object.keys(body).length === 2) throw new Error('Nothing has changed.');
    return body;
  }
  const consentChanged = (values, loaded) => PREFS.some(k => bool(values['pref_' + k]) !== (((loaded && loaded.preferences) || {})[k] === true));

  function listingBody(contactId, values, listingId) {
    const modes = ['Salon', 'Therapist home', 'Mobile'].filter(m => bool(values['mode_' + m]));
    return {
      contactId,
      ...(listingId ? { listingId } : {}),
      reason: reasonOf(values),
      ...(bool(values.override) ? { override: true } : {}),
      fields: { name: text(values.name), about: text(values.about), publicEmail: text(values.publicEmail), instagram: text(values.instagram), facebook: text(values.facebook), deliveryModes: modes, areasCovered: text(values.areasCovered) },
    };
  }

  /* ---- Payment links for other purchases (G7): extra branches, add-ons, an additional venue ---- */
  const ADDONS = [['bundle', 'Membership bundle'], ['certificate', 'Certificate'], ['badge', 'Badge'], ['sticker', 'Window sticker']];
  const BRANCHES = [['beauty', 'Beauty Therapists'], ['holistic', 'Holistic Therapists'], ['nails', 'Nail Technicians'], ['hair', 'Hairdressers & Barbers']];
  // The body of payment_link for these purchases: the customer checkout's own service values and fields. A quantity of 0 is left out.
  function extraLinkBody(kind, contactId, v) {
    if (kind === 'addon') {
      const addons = {};
      for (const [k] of ADDONS) {
        const n = Number(v['addon_' + k] || 0);
        if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error('Add-on quantities are whole numbers from 0 to 10.');
        if (n > 0) addons[k] = n;
      }
      if (!Object.keys(addons).length) throw new Error('Choose at least one add-on.');
      if (!ID.test(text(v.recordId))) throw new Error('Choose the membership.');
      return { contactId, service: 'membership_addon', recordId: text(v.recordId), addons };
    }
    if (kind === 'branch') {
      const branches = BRANCHES.map(b => b[0]).filter(k => bool(v['branch_' + k]));
      if (!branches.length) throw new Error('Choose at least one branch.');
      if (!ID.test(text(v.recordId))) throw new Error('Choose the membership.');
      return { contactId, service: 'membership_change', recordId: text(v.recordId), branches: branches.join(',') };
    }
    if (kind === 'venue') {
      if (!ID.test(text(v.schoolId)) || !ID.test(text(v.centreId))) throw new Error('Choose the school and the venue.');
      return { contactId, service: 'additional_venue', recordId: text(v.schoolId), centreId: text(v.centreId) };
    }
    throw new Error('Unknown purchase.');
  }

  // The action each section button runs: how its body is built from the form values, and whether it asks first.
  const OPS = {
    contact_save: { action: 'contact_profile_save', build: (c, v, st) => profileBody(c, v, st.data), confirm: (v, st) => (consentChanged(v, st.data) ? { title: 'Change marketing consent?', body: 'The customer’s contact preferences are changing. This is logged on their record with your reason.', yes: 'Save the change', no: 'Cancel' } : null) },
    renew_toggle: { action: 'auto_renew_set', build: (c, v) => ({ contactId: c, service: need(v.service, 'Choose membership or insurance.'), autoRenew: bool(v.autoRenew), reason: reasonOf(v) }), confirm: v => ({ title: bool(v.autoRenew) ? 'Switch auto-renew on?' : 'Switch auto-renew off?', body: 'This changes what happens at the next renewal for ' + text(v.service) + '. It does not cancel or refund the current term.', yes: 'Change it', no: 'Cancel' }) },
    doc_upload: { action: 'document_upload', build: (c, v) => ({ contactId: c, kind: text(v.kind) || 'membership', recordId: text(v.recordId) || 'current', ...(text(v.path) ? { path: text(v.path) } : {}), fileName: need(v.fileName, 'Choose a file.'), mimeType: need(v.mimeType, 'Choose a PDF, PNG, JPEG or Word file.'), dataBase64: need(v.dataBase64, 'Choose a file.'), reason: reasonOf(v) }) },
    signup_email: { action: 'account_signup_email', build: (c, v) => ({ contactId: c, reason: reasonOf(v), ...(bool(v.replacePending) ? { replacePending: true } : {}) }), confirm: () => ({ title: 'Send the sign-up email?', body: 'Catalyst sends the customer an email to set up their sign-in. It goes to the email address on their record.', yes: 'Send it', no: 'Cancel' }) },
    password_reset: { action: 'account_password_reset', build: (c, v) => ({ contactId: c, reason: reasonOf(v) }), confirm: () => ({ title: 'Send a password reset?', body: 'Catalyst sends the customer a password reset email to the address on their record.', yes: 'Send it', no: 'Cancel' }) },
    listing_save: { action: 'register_listing_save', build: (c, v) => listingBody(c, v, text(v.listingId)) },
    unpublish: { action: 'register_unpublish', build: (c, v) => ({ contactId: c, reason: reasonOf(v), ...(text(v.listingId) ? { listingId: text(v.listingId) } : {}) }), confirm: v => ({ title: 'Take this off the Register?', body: 'It stays off until a staff member republishes it. ' + (text(v.listingId) ? 'This is the business listing.' : 'This is the whole register entry.'), yes: 'Unpublish', no: 'Cancel' }) },
    republish: { action: 'register_republish', build: (c, v) => ({ contactId: c, reason: reasonOf(v), ...(text(v.listingId) ? { listingId: text(v.listingId) } : {}) }) },
    enhanced: { action: 'register_enhanced', build: (c, v) => ({ contactId: c, listingId: need(v.listingId, 'Choose a listing.'), until: need(v.until, 'Choose the end date.'), reason: reasonOf(v) }), confirm: v => ({ title: 'Grant an Enhanced listing?', body: 'No payment is taken. It runs until ' + text(v.until) + '.', yes: 'Grant it', no: 'Cancel' }) },
    retry_sync: { action: 'register_retry_sync', build: (c, v) => ({ contactId: c, recordKind: text(v.listingId) ? 'listing' : 'entry', ...(text(v.listingId) ? { listingId: text(v.listingId) } : {}), ...(text(v.reason) ? { reason: text(v.reason) } : {}) }) },
    venue_pin: { action: 'school_venue_pin', build: (c, v) => ({ contactId: c, schoolId: need(v.schoolId, 'Choose a school.'), venueId: need(v.venueId, 'Choose a venue.'), reason: reasonOf(v), latitude: need(v.latitude, 'Enter the latitude.'), longitude: need(v.longitude, 'Enter the longitude.') }) },
    venue_contact: { action: 'school_venue_contact', build: (c, v) => ({ contactId: c, schoolId: need(v.schoolId, 'Choose a school.'), venueId: need(v.venueId, 'Choose a venue.'), reason: reasonOf(v), publicEmail: text(v.publicEmail), publicMobile: text(v.publicMobile) }) },
    verify: { action: 'school_verify', build: (c, v) => ({ centreId: need(v.centreId, 'Choose a centre.'), reason: reasonOf(v), ...(bool(v.generateCode) ? { generateCode: true } : {}) }), confirm: v => ({ title: 'Verify this centre?', body: 'The centre becomes active and the school’s account Verified. ' + (bool(v.generateCode) ? 'A new registration code will be made.' : 'Its existing registration code is kept.'), yes: 'Verify', no: 'Cancel' }) },
  };

  // The load request for a section (a GET sends its body fields as the query).
  const SECTIONS = [
    { id: 'contact', title: 'Contact details and preferences', load: c => [['contact_profile', { contactId: c }]] },
    { id: 'renewals', title: 'Renewals and auto-renew', load: c => [['renewals', { contactId: c }]] },
    { id: 'documents', title: 'Documents', load: (c, p) => [['documents', { contactId: c, kind: p.kind || 'membership', recordId: p.recordId || 'current', ...(p.path ? { path: p.path } : {}) }]] },
    { id: 'signin', title: 'Sign-in help', load: c => [['account_status', { contactId: c }]] },
    { id: 'register', title: 'Professional Register', load: c => [['register', { contactId: c }]] },
    { id: 'payments', title: 'Payments, vouchers and accreditation', load: c => [['staff_vouchers', { contactId: c }], ['staff_accreditation', { contactId: c }]] },
    { id: 'school', title: 'School and venues', load: c => [['school_list', { contactId: c }], ['school_pending', {}]] },
  ];

  /* ---- The controller: state per customer and section, loads, and actions ---- */
  function createController({ call, confirm = async () => true, rerender = () => {}, now = Date.now }) {
    const states = new Map();
    const key = (c, s) => c + ':' + s;
    const get = (c, s) => states.get(key(c, s)) || { status: 'idle', data: null, error: '', notice: null, busy: false, params: {} };
    const set = (c, s, patch) => {
      const next = { ...get(c, s), ...patch };
      states.set(key(c, s), next);
      rerender(c, s);
      return next;
    };
    const message = e => text(e && e.message) || 'Something went wrong.';
    async function load(contactId, id, params = {}) {
      const section = SECTIONS.find(s => s.id === id);
      if (!section || !ID.test(text(contactId))) return null;
      set(contactId, id, { status: 'loading', error: '', params });
      try {
        const results = {};
        for (const [action, body] of section.load(contactId, params)) {
          try {
            results[action] = await call(action, body);
          } catch (e) {
            // The pending-verification queue is for the verification team: a refusal there must not hide the customer's own school.
            if (action === 'school_pending') results[action] = { centres: [], error: message(e) };
            else throw e;
          }
        }
        return set(contactId, id, { status: 'ready', data: id === 'payments' || id === 'school' ? results : Object.values(results)[0], loadedAt: now() });
      } catch (e) {
        return set(contactId, id, { status: 'error', error: message(e) });
      }
    }
    // Runs one operation: builds the body (a missing reason or answer is a message, not a call), asks first when the op says so, calls, reloads.
    async function run(contactId, id, op, values = {}) {
      const def = OPS[op];
      const st = get(contactId, id);
      if (!def || st.busy) return null;
      let body;
      try {
        body = def.build(contactId, values, st);
        const ask = def.confirm && def.confirm(values, st);
        if (ask && !(await confirm(ask))) return null;
      } catch (e) {
        return set(contactId, id, { notice: { tone: 'error', text: message(e) } });
      }
      set(contactId, id, { busy: true, notice: null });
      try {
        const out = await call(def.action, body);
        const notes = [];
        if (out && out.auditNote === false) notes.push('The change is saved, but the audit note on the customer record could not be written. Add a note by hand.');
        if (out && out.signInEmailUnchanged) notes.push('The email on the record changed. The customer’s sign-in email did not, so they still sign in with the old one.');
        if (out && out.consentChanged) notes.push('The consent change is logged on the record.');
        await load(contactId, id, st.params);
        return set(contactId, id, { busy: false, notice: { tone: notes.length ? 'warn' : 'ok', text: 'Saved.' + (notes.length ? ' ' + notes.join(' ') : ''), result: out } });
      } catch (e) {
        // A server message is shown as it is: it already says what is wrong (a refused field, a referral, a duplicate email).
        return set(contactId, id, { busy: false, notice: { tone: 'error', text: message(e) } });
      }
    }
    return { load, run, get, states };
  }

  /* ---- Renderers (strings) ---- */
  const field = (name, label, value = '', extra = '') => '<label class="r2s-f">' + esc(label) + '<input type="text" data-r2s-f="' + esc(name) + '" value="' + esc(value) + '" ' + extra + ' /></label>';
  const check = (name, label, on) => '<label class="r2s-check"><input type="checkbox" data-r2s-f="' + esc(name) + '"' + (on ? ' checked' : '') + ' /> ' + esc(label) + '</label>';
  const reasonBox = (hint = 'Why is this being changed?') => '<label class="r2s-f r2s-reason">Reason (required)<input type="text" data-r2s-f="reason" maxlength="500" placeholder="' + esc(hint) + '" /></label>';
  const btn = (op, label, cls = 'secondary', extra = '') => '<button type="button" class="button ' + cls + ' r2s-btn" data-r2s-op="' + esc(op) + '" ' + extra + '>' + esc(label) + '</button>';
  const row = (k, v) => '<div class="r2s-row"><dt>' + esc(k) + '</dt><dd>' + (v === '' || v == null ? '—' : esc(v)) + '</dd></div>';
  // The school's public page on the website (the portal returns it with the venues). Only an https link is offered; if there is none, say so.
  const pageLink = v => {
    const url = String((v && v.schoolPageUrl) || '');
    return /^https:\/\//.test(url)
      ? '<p class="r2s-pagelink"><a class="button secondary r2s-btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">View school page</a></p>'
      : '<p class="v12-muted">This school has no page on the website yet.</p>';
  };
  const chip = (label, tone) => '<span class="r2-chip r2-chip--' + esc(tone || 'ok') + '">' + esc(label) + '</span>';
  const yesNo = v => (v ? 'On' : 'Off');

  function contactBody(d) {
    const x = d.details || {};
    const p = d.preferences || {};
    return '<div class="r2s-grid">' +
      field('firstName', 'First name', x.firstName) + field('lastName', 'Surname', x.lastName) + field('email', 'Email address', x.email) +
      field('phone', 'Phone', x.phone) + field('mobile', 'Mobile', x.mobile) +
      field('addressLine1', 'Address line 1', x.addressLine1) + field('addressLine2', 'Address line 2', x.addressLine2) + field('addressLine3', 'Address line 3', x.addressLine3) +
      field('town', 'Town or city', x.town) + field('county', 'County', x.county) + field('postcode', 'Postcode', x.postcode) + field('country', 'Country', x.country) + '</div>' +
      '<fieldset class="r2s-prefs"><legend>How the Guild may contact them' + (p.updatedOn ? ' <small>(updated ' + esc(String(p.updatedOn).slice(0, 10)) + (d.preferencesSource ? ', ' + esc(d.preferencesSource) : '') + ')</small>' : '') + '</legend>' +
      [['email', 'Email'], ['sms', 'SMS'], ['post', 'Post'], ['guildGazette', 'Guild Gazette'], ['newsAndOffers', 'News and special offers']].map(([k, l]) => check('pref_' + k, l, p[k] === true)).join('') + '</fieldset>' +
      reasonBox('For example: customer rang to update their address') + '<div class="r2s-actions">' + btn('contact_save', 'Save changes', 'primary') + '</div>';
  }
  function renewalsBody(d) {
    const items = d.items || [];
    if (!items.length) return '<p class="v12-muted">No current membership or policy to show.</p>';
    return items.map(i => {
      const s = i.staff || {};
      return '<section class="r2s-card"><h5>' + esc(i.kind === 'insurance' ? 'Insurance' : 'Membership') + ' ' + (s.holdReason ? chip('On hold: ' + s.holdReason, 'danger') : '') + (s.renewalStatus ? chip(s.renewalStatus, s.renewalStatus === 'Failed' || s.renewalStatus === 'Retrying' ? 'danger' : 'ok') : '') + '</h5><dl class="r2s-dl">' +
        row('Pays', i.paymentFrequency) + row('Next payment', i.nextPaymentDate) + row('Term ends', i.termEnd) +
        row('Instalments left', i.instalments == null ? 'Not available yet' : i.instalments) + row('Balance', i.outstandingBalancePence == null ? 'Not available yet' : money(i.outstandingBalancePence)) +
        row('Auto-renew', yesNo(s.autoRenew) + (s.autoRenewChangedOn ? ' (changed ' + String(s.autoRenewChangedOn).slice(0, 10) + (s.autoRenewChangedSource ? ' by ' + s.autoRenewChangedSource : '') + ')' : '')) +
        (s.holdReason ? row('Hold set by', s.holdSetBy ? s.holdSetBy + (s.holdSetOn ? ' on ' + String(s.holdSetOn).slice(0, 10) : '') : 'not recorded') : '') + row('Stripe subscription', s.subscriptionStatus) + '</dl>' +
        '<div class="r2s-inline" data-r2s-form="renew-' + esc(i.kind) + '"><input type="hidden" data-r2s-f="service" value="' + esc(i.kind) + '" /><input type="hidden" data-r2s-f="autoRenew" value="' + (s.autoRenew ? 'false' : 'true') + '" />' + reasonBox() + btn('renew_toggle', s.autoRenew ? 'Switch auto-renew off' : 'Switch auto-renew on', 'secondary') + '</div></section>';
    }).join('') + (d.autoRenewHistory && d.autoRenewHistory.length ? '<h5>Auto-renew changes</h5><table class="r2s-table"><thead><tr><th>When</th><th>What</th><th>From</th><th>To</th><th>Source</th><th>By</th></tr></thead><tbody>' + d.autoRenewHistory.map(h => '<tr><td>' + esc(String(h.changedOn).slice(0, 16).replace('T', ' ')) + '</td><td>' + esc(h.service) + '</td><td>' + yesNo(h.from) + '</td><td>' + yesNo(h.to) + '</td><td>' + esc(h.source) + '</td><td>' + esc(h.changedBy || '') + '</td></tr>').join('') + '</tbody></table>' : '');
  }
  function documentsBody(d, st) {
    const items = d.items || [];
    const params = (st && st.params) || {};
    return (d.message ? '<p class="v12-muted">' + esc(d.message) + '</p>' : '') +
      (items.length ? '<ul class="r2s-files">' + items.map(f => '<li>' + (f.isFolder ? '<button type="button" class="r2-edit" data-r2s-open-folder="' + esc((params.path ? params.path + '.' : '') + f.id) + '">&#128193; ' + esc(f.name) + '</button>' : '<span>&#128196; ' + esc(f.name) + '</span>') + '<small>' + esc(String(f.modifiedAt || '').slice(0, 10)) + '</small></li>').join('') + '</ul>' : d.folderId ? '<p class="v12-muted">This folder is empty.</p>' : '') +
      (params.path ? '<p><button type="button" class="r2-edit" data-r2s-open-folder="' + esc(params.path.split('.').slice(0, -1).join('.')) + '">&larr; Up one folder</button></p>' : '') +
      (d.folderId ? '<div class="r2s-upload" data-r2s-form="upload"><h5>Upload for the customer</h5><input type="file" data-r2s-file accept=".pdf,.png,.jpg,.jpeg,.docx" />' + '<small>PDF, PNG, JPEG or Word, under 5 MB. It goes into the folder shown above.</small>' + reasonBox('For example: customer emailed it') + btn('doc_upload', 'Upload', 'secondary') + '</div>' : '');
  }
  function signinBody(d) {
    const a = d.account || {};
    const state = !a.exists ? chip('No account yet', 'warn') : a.confirmed ? chip('Has an account (' + (a.status || 'active') + ')', 'ok') : chip('Invited, not accepted', 'warn');
    return '<p>' + state + ' <small>' + esc(d.email || '') + '</small></p><dl class="r2s-dl">' + (a.invitedOn ? row('Invited', String(a.invitedOn).slice(0, 10)) : '') + (a.createdOn ? row('Created', String(a.createdOn).slice(0, 10)) : '') + '</dl>' +
      '<p class="v12-muted">The portal sign-in email is held separately from the CRM email. If they differ, this shows no account.</p>' + reasonBox('For example: never received the email') +
      '<div class="r2s-actions">' + (!a.exists || !a.confirmed ? btn('signup_email', a.exists ? 'Replace the unaccepted invitation' : 'Send the sign-up email', 'primary') : '') + (a.exists && !a.confirmed ? check('replacePending', 'Yes, replace the invitation (Catalyst cannot resend it)', false) : '') + (a.confirmed ? btn('password_reset', 'Send a password reset', 'primary') : '') + '</div>';
  }
  function registerBody(d) {
    const e = d.entry;
    if (!e) return '<p class="v12-muted">This customer has not activated a Register entry.</p>';
    const sync = s => (s && s.status ? chip('Website: ' + s.status, s.status === 'Failed' ? 'danger' : s.status === 'Synced' ? 'ok' : 'warn') : '');
    return '<dl class="r2s-dl">' + row('Registration', e.status) + row('Ends', e.endDate) + row('Published', e.published ? 'Yes' : e.staffUnpublished ? 'No, unpublished by staff' : 'No') + (e.unpublishReason ? row('Unpublish reason', e.unpublishReason) : '') + row('Last edited by', e.lastEditedBy) + '</dl><p>' + sync(e.sync) + (e.sync && e.sync.error ? ' <small>' + esc(e.sync.error) + '</small>' : '') + '</p>' +
      '<div class="r2s-inline" data-r2s-form="entry">' + reasonBox() + '<div class="r2s-actions">' + (e.staffUnpublished ? btn('republish', 'Republish the entry') : btn('unpublish', 'Unpublish the entry', 'danger-outline')) + btn('retry_sync', 'Retry website sync') + '</div></div>' +
      (d.listings || []).map(l => '<section class="r2s-card" data-r2s-form="listing-' + esc(l.id) + '"><h5>' + esc(l.name || 'Business listing') + ' ' + chip(l.level + (l.enhancedUntil ? ' until ' + l.enhancedUntil : ''), l.level === 'Enhanced' ? 'ok' : 'warn') + (l.staffUnpublished ? chip('Unpublished', 'danger') : '') + sync(l.sync) + '</h5>' +
        '<input type="hidden" data-r2s-f="listingId" value="' + esc(l.id) + '" /><div class="r2s-grid">' + field('name', 'Business name', l.name) + field('publicEmail', 'Public email', l.publicEmail) + field('instagram', 'Instagram', l.instagram) + field('facebook', 'Facebook', l.facebook) + field('areasCovered', 'Areas covered', l.areasCovered) + '</div>' +
        '<label class="r2s-f">About<textarea data-r2s-f="about" rows="3">' + esc(l.about) + '</textarea></label><fieldset class="r2s-prefs"><legend>How they work</legend>' + ['Salon', 'Therapist home', 'Mobile'].map(m => check('mode_' + m, m, (l.deliveryModes || []).includes(m))).join('') + '</fieldset>' +
        (e.status !== 'Current' ? check('override', 'Edit although the registration is not current (recorded in the note)', false) : '') + reasonBox() +
        '<div class="r2s-actions">' + btn('listing_save', 'Save listing', 'primary') + (l.staffUnpublished ? btn('republish', 'Republish') : btn('unpublish', 'Unpublish', 'danger-outline')) + btn('retry_sync', 'Retry sync') + '</div>' +
        '<div class="r2s-inline"><label class="r2s-f">Enhanced until<input type="date" data-r2s-f="until" /></label>' + btn('enhanced', 'Grant Enhanced listing (no payment)') + '</div></section>').join('') +
      '<section class="r2s-card" data-r2s-form="listing-new"><h5>New business listing</h5><div class="r2s-grid">' + field('name', 'Business name') + field('publicEmail', 'Public email') + '</div>' + reasonBox() + btn('listing_save', 'Create listing') + '</section>';
  }
  function paymentsBody(d, st) {
    const v = (d.staff_vouchers && d.staff_vouchers.vouchers) || [];
    const acc = (d.staff_accreditation && d.staff_accreditation.records) || [];
    return '<h5>Vouchers</h5>' + (d.staff_vouchers && d.staff_vouchers.customerSees === false ? '<p class="v12-muted">Customers do not see vouchers yet.</p>' : '') +
      (v.length ? '<table class="r2s-table"><thead><tr><th>Voucher</th><th>Value</th><th>Valid until</th><th>Status</th><th>Code</th></tr></thead><tbody>' + v.map(x => '<tr><td>' + esc(x.title) + '</td><td>' + esc(x.value == null ? '—' : '£' + x.value) + '</td><td>' + esc(x.validUntil || '—') + '</td><td>' + chip(x.status, x.usable ? 'ok' : 'warn') + '</td><td>' + esc(x.code || '—') + '</td></tr>').join('') + '</tbody></table>' : '<p class="v12-muted">No personal vouchers.</p>') +
      '<h5>Accreditation</h5>' + (acc.length ? '<table class="r2s-table"><thead><tr><th>Application</th><th>Status</th><th>Type</th><th>Payment</th><th></th></tr></thead><tbody>' + acc.map(a => '<tr><td>' + esc(a.reference || a.title) + '</td><td>' + esc(a.status) + '</td><td>' + esc(a.type || '—') + '</td><td>' + esc(a.paymentStatus || '—') + '</td><td>' + (a.payableOnline ? '<button type="button" class="button secondary r2s-btn" data-r2s-pay="accreditation" data-id="' + esc(a.id) + '">Create payment link</button>' : '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="v12-muted">No accreditation applications.</p>') + extraLinksHtml(st);
  }
  function extraLinksHtml(st) {
    const ms = (st && st.params && st.params.memberships) || [];
    if (!ms.length) return '<h5>Payment links for other purchases</h5><p class="v12-muted">Add-ons and extra branches need a current membership. This customer has none to show.</p>';
    const select = '<label class="r2s-f">Membership<select data-r2s-f="recordId">' + ms.map(m => '<option value="' + esc(m.id) + '">' + esc(m.label) + '</option>').join('') + '</select></label>';
    return '<h5>Payment links for other purchases</h5><p class="v12-muted">The customer pays on a secure page. You will be asked to turn the call recording off first.</p>' +
      '<section class="r2s-card" data-r2s-form="link-addon"><h5>Membership add-ons</h5>' + select + '<div class="r2s-grid">' + ADDONS.map(([k, l]) => '<label class="r2s-f">' + esc(l) + ' (0 to 10)<input type="number" min="0" max="10" value="0" data-r2s-f="addon_' + k + '" /></label>').join('') + '</div><div class="r2s-actions"><button type="button" class="button secondary r2s-btn" data-r2s-link="addon">Create add-on payment link</button></div></section>' +
      '<section class="r2s-card" data-r2s-form="link-branch"><h5>Extra branches (pro-rated for the days left)</h5>' + select + '<fieldset class="r2s-prefs"><legend>Branches to add</legend>' + BRANCHES.map(([k, l]) => check('branch_' + k, l, false)).join('') + '</fieldset><div class="r2s-actions"><button type="button" class="button secondary r2s-btn" data-r2s-link="branch">Create branch payment link</button></div></section>';
  }
  function schoolBody(d, st) {
    const schools = (d.school_list && d.school_list.schools) || [];
    const pending = (d.school_pending && d.school_pending.centres) || [];
    const params = (st && st.params) || {};
    const venues = params.venues;
    return (schools.length ? '<ul class="r2s-files">' + schools.map(s => '<li><span>' + esc(s.name) + ' <small>' + esc(s.status || '') + '</small></span><button type="button" class="r2-edit" data-r2s-school="' + esc(s.id) + '">Venues</button></li>').join('') + '</ul>' : '<p class="v12-muted">This customer has no school application.</p>') +
      (venues ? '<div class="r2s-venues">' + pageLink(venues) + ((venues.venues || []).filter(x => !x.isMain).map(x => ({ ...x, latitude: x.latitude !== undefined ? x.latitude : (x.location || {}).latitude, longitude: x.longitude !== undefined ? x.longitude : (x.location || {}).longitude }))).map(x => '<section class="r2s-card" data-r2s-form="venue-' + esc(x.id) + '"><h5>' + esc(x.name) + ' ' + chip(x.status || x.state || '', 'ok') + '</h5><input type="hidden" data-r2s-f="schoolId" value="' + esc(venues.schoolId) + '" /><input type="hidden" data-r2s-f="venueId" value="' + esc(x.id) + '" />' +
        '<div class="r2s-grid">' + field('publicEmail', 'Public email', x.publicEmail) + field('publicMobile', 'Public mobile', x.publicMobile) + field('latitude', 'Map latitude', x.latitude) + field('longitude', 'Map longitude', x.longitude) + '</div>' + reasonBox() + '<div class="r2s-actions">' + btn('venue_contact', 'Save public contact') + btn('venue_pin', 'Save map pin') + (x.state === 'draft' ? '<button type="button" class="button secondary r2s-btn" data-r2s-link="venue">Create venue payment link</button>' : '') + '</div></section>').join('') + '</div>' + ((venues.venues || []).some(x => !x.isMain) ? '' : '<p class="v12-muted">This school has no additional venues. The main centre is edited by the school.</p>') : '') +
      '<h5>Waiting for verification (all schools)</h5>' + (d.school_pending && d.school_pending.error ? '<p class="v12-muted">The verification queue is not available to you.</p>' : pending.length ? pending.map(c => '<section class="r2s-card" data-r2s-form="verify-' + esc(c.id) + '"><strong>' + esc(c.name) + '</strong> <small>' + esc([c.town, c.postcode].filter(Boolean).join(', ')) + '</small><input type="hidden" data-r2s-f="centreId" value="' + esc(c.id) + '" />' + reasonBox('For example: documents checked') + check('generateCode', 'Make a registration code if the school has none', false) + btn('verify', 'Verify', 'primary') + '</section>').join('') : '<p class="v12-muted">Nothing is waiting.</p>');
  }
  const RENDER = { contact: contactBody, renewals: renewalsBody, documents: documentsBody, signin: signinBody, register: registerBody, payments: paymentsBody, school: schoolBody };

  function sectionHtml(def, st) {
    const body = st.status === 'loading' ? '<p class="v12-muted" role="status"><span class="r2-spin" aria-hidden="true"></span> Loading…</p>'
      : st.status === 'error' ? '<p class="v12-warning" role="alert">' + esc(st.error) + '</p><p><button type="button" class="r2-edit" data-r2s-reload="' + esc(def.id) + '">Try again</button></p>'
      : st.status === 'ready' && st.data ? RENDER[def.id](st.data, st) : '<p class="v12-muted">Open this section to load it.</p>';
    const notice = st.notice ? '<p class="r2s-notice r2s-notice--' + esc(st.notice.tone) + '" role="status">' + esc(st.notice.text) + '</p>' : '';
    return notice + '<div class="r2s-body' + (st.busy ? ' is-busy' : '') + '">' + body + '</div>';
  }
  // The whole block under the banner: one collapsed panel per section (a section loads when it is first opened).
  function shellHtml(contactId, opts = {}) {
    if (!ID.test(text(contactId))) return '';
    const hide = new Set(opts.hide || []);
    return '<section class="r2s-root" data-r2s-root="' + esc(contactId) + '" aria-label="Staff sections">' + SECTIONS.filter(s => !hide.has(s.id)).map(s => '<details class="r2s-sec" data-r2s-sec="' + esc(s.id) + '"><summary>' + esc(s.title) + '</summary><div class="r2s-inner" data-r2s-inner="' + esc(s.id) + '"></div></details>').join('') + '</section>';
  }
  // The Dashboard stage for the banner and the Contact section ("Stage 2: current membership").
  function stageLabel(dashboard) {
    if (!dashboard || !dashboard.stage) return '';
    // The portal's subgroup already carries the stage (1a, 1b, 1c).
    return 'Stage ' + (dashboard.subgroup || dashboard.stage) + (dashboard.reason ? ': ' + dashboard.reason : '') + (dashboard.customerSees === false ? ' (not shown to customers yet)' : '');
  }

  /* ---- DOM glue ---- */
  function init(host, doc) {
    const d = doc || document;
    const ctl = createController({
      call: (a, b) => window.BGStaffApi.call(a, b),
      confirm: o => (host.confirm ? host.confirm(o) : Promise.resolve(true)),
      rerender: (c, s) => {
        const el = d.querySelector('[data-r2s-root="' + c + '"] [data-r2s-inner="' + s + '"]');
        if (el) el.innerHTML = sectionHtml(SECTIONS.find(x => x.id === s), ctl.get(c, s));
        if (s === 'contact') stages.refresh && stages.refresh();
      },
    });
    const stages = { cache: new Map(), refresh: null };
    // The customer's current memberships (Deals the widget already loaded), for the add-on and branch links.
    const membershipsOf = h => (((h.state && h.state.lists && h.state.lists.Deals) || []).filter(x => x && String(x.Stage || '').toLowerCase() === 'active')).map(x => ({ id: String(x.id), label: [x.Deal_Name || 'Membership', x.Membership_Type, x.Expiry_Date ? 'ends ' + x.Expiry_Date : ''].filter(Boolean).join(' · ') }));
    const valuesIn = el => {
      const out = {};
      el.querySelectorAll('[data-r2s-f]').forEach(i => {
        out[i.dataset.r2sF] = i.type === 'checkbox' ? i.checked : i.value;
      });
      return out;
    };
    // The form a button belongs to: its nearest data-r2s-form, else the section.
    const formOf = b => b.closest('[data-r2s-form]') || b.closest('[data-r2s-inner]');
    async function readFile(input) {
      const f = input && input.files && input.files[0];
      if (!f) return {};
      const buf = await f.arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return { fileName: f.name, mimeType: f.type, dataBase64: btoa(bin) };
    }
    d.addEventListener('toggle', ev => {
      const sec = ev.target && ev.target.dataset && ev.target.dataset.r2sSec;
      if (!sec || !ev.target.open) return;
      const root = ev.target.closest('[data-r2s-root]');
      if (root && ctl.get(root.dataset.r2sRoot, sec).status === 'idle') ctl.load(root.dataset.r2sRoot, sec, sec === 'payments' ? { memberships: membershipsOf(host) } : {});
    }, true);
    d.addEventListener('click', async ev => {
      const t = ev.target.closest && ev.target.closest('[data-r2s-op],[data-r2s-reload],[data-r2s-open-folder],[data-r2s-school],[data-r2s-pay],[data-r2s-link]');
      if (!t) return;
      const root = t.closest('[data-r2s-root]');
      const inner = t.closest('[data-r2s-inner]');
      if (!root || !inner) return;
      const c = root.dataset.r2sRoot,
        s = inner.dataset.r2sInner;
      if (t.dataset.r2sReload) return ctl.load(c, s, ctl.get(c, s).params);
      if (t.dataset.r2sOpenFolder !== undefined) return ctl.load(c, s, { path: t.dataset.r2sOpenFolder });
      if (t.dataset.r2sSchool) {
        const id = t.dataset.r2sSchool;
        try {
          const v = await window.BGStaffApi.call('school_venues', { contactId: c, schoolId: id });
          return ctl.load(c, s, { venues: { ...v, schoolId: id } });
        } catch (e) {
          return ctl.load(c, s, {});
        }
      }
      if (t.dataset.r2sPay) return host.startLink && host.startLink({ service: t.dataset.r2sPay, recordId: t.dataset.id, contactId: c });
      if (t.dataset.r2sLink) {
        try {
          const v = valuesIn(formOf(t));
          const body = extraLinkBody(t.dataset.r2sLink, c, t.dataset.r2sLink === 'venue' ? { schoolId: (ctl.get(c, s).params.venues || {}).schoolId, centreId: v.venueId } : v);
          return host.startLink && host.startLink({ contactId: c, body });
        } catch (e) {
          return host.toast && host.toast(String(e.message || e));
        }
      }
      const form = formOf(t);
      let values = valuesIn(form);
      if (t.dataset.r2sOp === 'doc_upload') values = { ...values, ...(await readFile(form.querySelector('[data-r2s-file]'))) };
      // A form inside a section carries values from the section too (kind, record and folder for an upload).
      return ctl.run(c, s, t.dataset.r2sOp, { ...values, path: (ctl.get(c, s).params || {}).path });
    });
    let stageFor = '';
    stages.mount = () => {
      // The Dashboard stage for the banner: asked once per customer, and a refusal just leaves the banner without it.
      const c = host.state && host.state.contact;
      if (c && String(c.id) !== stageFor && window.BGStaffApi) {
        stageFor = String(c.id);
        Promise.resolve(window.BGStaffApi.call('contact_stage', { contactId: String(c.id) }))
          .then(r => {
            window.__bgStage = { contactId: String(c.id), dashboard: r && r.dashboard };
            if (host.render) host.render();
          })
          .catch(() => {});
      }
      d.querySelectorAll('[data-r2s-root]').forEach(root => {
        const c = root.dataset.r2sRoot;
        root.querySelectorAll('[data-r2s-inner]').forEach(inner => {
          if (!inner.innerHTML) inner.innerHTML = sectionHtml(SECTIONS.find(x => x.id === inner.dataset.r2sInner), ctl.get(c, inner.dataset.r2sInner));
        });
      });
    };
    return { ctl, mount: stages.mount };
  }

  return { extraLinkBody, ADDONS, BRANCHES, ACTIONS, OPS, SECTIONS, PREFS, createController, profileBody, listingBody, consentChanged, sectionHtml, shellHtml, stageLabel, RENDER, init };
});
