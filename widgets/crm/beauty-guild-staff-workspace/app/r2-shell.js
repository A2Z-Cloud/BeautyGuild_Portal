/* Staff Workspace Round 2, phase A: the tab shell (W1), the customer banner (W2) and the layout items of W8.
 * The tab model is plain logic with no DOM, so the node tests can run it. The browser part at the bottom attaches it to the widget through
 * window.BGR2Host (select, state, render), which widget.js sets. Nothing here calls the portal. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BGR2Shell = api;
})(this, function () {
  'use strict';
  const CAP = 10;
  const WARN_AT = 8;
  const MAX_VISIBLE = 6;
  const STORE_KEY = 'bg-staff-tabs-v1';
  const STALE_MS = 2 * 60 * 1000;
  // One colour per customer, from the contact id. Pink and lilac lead, then teal, blue, green, amber, plum, coral, slate.
  const PALETTE = ['#d6336c', '#7c5cbf', '#0f9b8e', '#2f6fd1', '#2f9e44', '#e08a00', '#9c36b5', '#e8590c', '#4a6572', '#c2255c'];
  const text = v => (v == null ? '' : String(v).trim());

  function colourFor(contactId) {
    const s = text(contactId);
    if (!s) return '#8a8aa0';
    let h = 0;
    for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }
  const keyOf = (entity, id) => text(entity) + ':' + text(id);

  // A policy waiting on the Insurance team, or with a referral a manager has not cleared, blocks the payment link.
  function isReferred(entity, record) {
    if (!record || entity !== 'Insurance_Policy') return false;
    const status = text(record.Application_Status);
    const risk = text(record.Risk_Status);
    if (status === 'Referred' || risk === 'Referred' || risk === 'Stopped') return true;
    const reason = record.Referral_Reason;
    const hasReason = Array.isArray(reason) ? reason.length > 0 : Boolean(text(reason));
    return hasReason && !text(record.Referral_Cleared_On);
  }

  // A journey has unsaved changes when its answers differ from what was last saved to the CRM draft (or it was never saved).
  const journeyDirty = j => Boolean(j && j.step >= 0 && j.kind && JSON.stringify(j.answers || {}) !== j.savedFingerprint && Object.keys(j.answers || {}).length > 0);

  // Actions that leave the workspace and open CRM in a browser tab carry an external-link mark, so staff know before they click.
  const EXTERNAL_SELECTOR = '[data-action="open"],[data-action="email"],[data-action="crm-actions"],[data-action="docs-open"],[data-action="edit"]';
  const EXTERNAL_MARK = '<span class="r2-ext" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></span>';
  function markExternal(root) {
    const els = root && root.querySelectorAll ? root.querySelectorAll(EXTERNAL_SELECTOR) : [];
    let n = 0;
    els.forEach(el => {
      if (el.dataset && el.dataset.r2Ext === '1') return;
      if (el.dataset) el.dataset.r2Ext = '1';
      el.insertAdjacentHTML('beforeend', EXTERNAL_MARK);
      if (el.setAttribute) el.setAttribute('title', 'Opens CRM in a new browser tab');
      n += 1;
    });
    return n;
  }

  function memoryStorage() {
    const m = new Map();
    return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k) };
  }
  // Browser storage can be blocked inside the CRM Web Tab iframe, so every use is wrapped and falls back to memory (the tabs then last for the
  // session only). The spec's server-side store is not built (it needs a CRM function action).
  function safeStorage(candidate) {
    try {
      if (!candidate) throw new Error('none');
      const probe = STORE_KEY + '-probe';
      candidate.setItem(probe, '1');
      candidate.removeItem(probe);
      return { storage: candidate, persistent: true };
    } catch (_) {
      return { storage: memoryStorage(), persistent: false };
    }
  }

  function createTabs({ storage, now = Date.now, cap = CAP, warnAt = WARN_AT } = {}) {
    const s = safeStorage(storage);
    let tabs = [];
    let activeKey = null;
    const listeners = [];
    const emit = () => listeners.forEach(fn => fn());
    const save = () => {
      try {
        s.storage.setItem(STORE_KEY, JSON.stringify({ activeKey, savedAt: now(), tabs: tabs.map(({ key, entity, id, label, contactId }) => ({ key, entity, id, label, contactId })) }));
      } catch (_) {
        /* storage full or blocked: the tabs still work for this session */
      }
    };
    const find = key => tabs.find(t => t.key === key);
    const api = {
      persistent: s.persistent,
      onChange: fn => listeners.push(fn),
      all: () => tabs.slice(),
      active: () => find(activeKey) || null,
      count: () => tabs.length,
      atWarning: () => tabs.length >= warnAt,
      atCap: () => tabs.length >= cap,
      // Opening a record that is already open focuses its tab: one tab per module and record id.
      open({ entity, id, label, contactId = '', referred = false }) {
        if (!text(entity) || !text(id)) return { ok: false, reason: 'invalid' };
        const key = keyOf(entity, id);
        const existing = find(key);
        if (existing) {
          existing.label = text(label) || existing.label;
          existing.referredRecord = Boolean(referred);
          existing.referred = Boolean(referred);
          existing.lastFocused = now();
          activeKey = key;
          save();
          emit();
          return { ok: true, tab: existing, existed: true, warning: false };
        }
        if (tabs.length >= cap) return { ok: false, reason: 'cap' };
        const tab = { key, entity: text(entity), id: text(id), label: text(label) || text(entity), contactId: text(contactId), colour: colourFor(contactId || id), dirty: false, referred: Boolean(referred), referredRecord: Boolean(referred), stale: false, openedAt: now(), lastFocused: now() };
        tabs.push(tab);
        activeKey = key;
        save();
        emit();
        return { ok: true, tab, existed: false, warning: tabs.length >= warnAt };
      },
      activate(key) {
        const t = find(key);
        if (!t) return null;
        activeKey = key;
        t.lastFocused = now();
        save();
        emit();
        return t;
      },
      // Closing the active tab moves to its neighbour. The caller asks before closing one with unsaved changes (needsConfirm).
      needsConfirm: key => Boolean(find(key) && find(key).dirty),
      close(key) {
        const i = tabs.findIndex(t => t.key === key);
        if (i < 0) return null;
        tabs.splice(i, 1);
        if (activeKey === key) activeKey = tabs.length ? tabs[Math.min(i, tabs.length - 1)].key : null;
        save();
        emit();
        return find(activeKey) || null;
      },
      setDirty(key, value) {
        const t = find(key);
        if (t && t.dirty !== Boolean(value)) {
          t.dirty = Boolean(value);
          emit();
        }
      },
      setReferred(key, value) {
        const t = find(key);
        if (t && t.referred !== Boolean(value)) {
          t.referred = Boolean(value);
          emit();
        }
      },
      // Only the active tab refreshes on its own; a background tab is refreshed when focused if older than two minutes. `changedElsewhere` shows the icon.
      markStale(key, value = true) {
        const t = find(key);
        if (t) {
          t.stale = Boolean(value);
          emit();
        }
      },
      needsRefresh: key => {
        const t = find(key);
        return Boolean(t && (t.stale || now() - (t.refreshedAt || t.openedAt) > STALE_MS));
      },
      refreshed(key) {
        const t = find(key);
        if (t) {
          t.refreshedAt = now();
          t.stale = false;
          emit();
        }
      },
      // Tabs that fit in the strip, and the rest for the "+n" menu. The active tab is always visible.
      split(maxVisible = MAX_VISIBLE) {
        if (tabs.length <= maxVisible) return { visible: tabs.slice(), overflow: [] };
        let visible = tabs.slice(0, maxVisible);
        const a = find(activeKey);
        if (a && !visible.includes(a)) visible = [...visible.slice(0, maxVisible - 1), a];
        return { visible, overflow: tabs.filter(t => !visible.includes(t)) };
      },
      // The list as it stands, for the server copy.
      exportState: () => ({ activeKey, tabs: tabs.map(({ key, entity, id, label, contactId }) => ({ key, entity, id, label, contactId })) }),
      // When the browser copy was last saved (0 if never), to compare with the server copy.
      localSavedAt() {
        try {
          const raw = JSON.parse(s.storage.getItem(STORE_KEY) || 'null');
          return raw && Number.isFinite(raw.savedAt) ? raw.savedAt : 0;
        } catch (_) {
          return 0;
        }
      },
      // Take a list from the server: the same validation as a restore from storage.
      importList(list, active) {
        tabs = [];
        for (const t of (Array.isArray(list) ? list : []).slice(0, cap)) {
          if (!/^[A-Za-z_]{2,40}$/.test(text(t.entity)) || !/^\d{8,30}$/.test(text(t.id))) continue;
          const key = keyOf(t.entity, t.id);
          if (find(key)) continue;
          tabs.push({ key, entity: t.entity, id: text(t.id), label: text(t.label) || t.entity, contactId: text(t.contactId), colour: colourFor(t.contactId || t.id), dirty: false, referred: false, referredRecord: false, stale: false, openedAt: now(), lastFocused: now() });
        }
        activeKey = find(active) ? active : tabs.length ? tabs[0].key : null;
        save();
        emit();
        return tabs.slice();
      },
      // Restore from the stored list. Each entry is validated; a record that no longer opens is dropped by the caller.
      restore() {
        let raw = null;
        try {
          raw = JSON.parse(s.storage.getItem(STORE_KEY) || 'null');
        } catch (_) {
          raw = null;
        }
        if (!raw || !Array.isArray(raw.tabs)) return [];
        tabs = [];
        for (const t of raw.tabs.slice(0, cap)) {
          if (!/^[A-Za-z_]{2,40}$/.test(text(t.entity)) || !/^\d{8,30}$/.test(text(t.id))) continue;
          const key = keyOf(t.entity, t.id);
          if (find(key)) continue;
          tabs.push({ key, entity: t.entity, id: text(t.id), label: text(t.label) || t.entity, contactId: text(t.contactId), colour: colourFor(t.contactId || t.id), dirty: false, referred: false, stale: false, openedAt: now(), lastFocused: now() });
        }
        activeKey = find(raw.activeKey) ? raw.activeKey : tabs.length ? tabs[0].key : null;
        emit();
        return tabs.slice();
      },
    };
    return api;
  }

  /* ---- server copy of the tab list (portal /staff/tabs, actions tabs_load and tabs_save) ---- */
  // Which copy to use after a reload: the one saved last. An empty copy never wins over one with tabs.
  function chooseRestore(local, server) {
    const l = (local && local.tabs) || [];
    const sv = (server && server.tabs) || [];
    if (!sv.length) return { source: 'local' };
    if (!l.length) return { source: 'server' };
    return (server.savedAt || 0) > (local.savedAt || 0) ? { source: 'server' } : { source: 'local' };
  }
  // Saves the list a moment after the last change (so a burst of clicks is one save). A refusal that says the feature is off stops it for the session;
  // any other failure is ignored and tried again on the next change. Timers are injected so the tests need no clock.
  function createServerSync({ call, delayMs = 1500, setTimer = setTimeout, clearTimer = clearTimeout }) {
    let timer = null;
    let off = false;
    let pending = null;
    const api = {
      get off() {
        return off;
      },
      async load() {
        try {
          return await call('tabs_load', {});
        } catch (e) {
          if (/not available|NOT_AVAILABLE|unknown action/i.test(String((e && (e.code || e.message)) || ''))) off = true;
          return null;
        }
      },
      schedule(state) {
        if (off) return;
        pending = state;
        if (timer) clearTimer(timer);
        timer = setTimer(() => api.flush(), delayMs);
      },
      async flush() {
        timer = null;
        if (off || !pending) return false;
        const body = pending;
        pending = null;
        try {
          await call('tabs_save', body);
          return true;
        } catch (e) {
          if (/not available|NOT_AVAILABLE|unknown action/i.test(String((e && (e.code || e.message)) || ''))) off = true;
          return false;
        }
      },
    };
    return api;
  }

  /* ---- browser part ---- */
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function tabLabel(entity, record, contact) {
    const name = contact ? text(contact.Full_Name || [contact.First_Name, contact.Last_Name].filter(Boolean).join(' ')) : '';
    const kind = { Contacts: 'Customer', Deals: 'Membership', Membership: 'Membership', Insurance_Policy: 'Policy', Training_Centre_Accred: 'Accreditation', Accounts: 'School' }[entity] || entity;
    const title = text(record && (record.Full_Name || record.Deal_Name || record.Policy_Number || record.Name || record.Account_Name));
    return (name && entity !== 'Contacts' ? name.split(' ')[0] + ' · ' : '') + (title && entity === 'Contacts' ? title : kind);
  }

  function stripHtml(model, atHome) {
    const { visible, overflow } = model.split();
    const active = model.active();
    const tab = t =>
      '<div class="r2-tab' + (active && active.key === t.key ? ' is-active' : '') + '" role="presentation" style="--tab-colour:' + t.colour + '">' +
      '<button type="button" class="r2-tab-main" role="tab" aria-selected="' + (active && active.key === t.key ? 'true' : 'false') + '" data-r2="activate" data-key="' + esc(t.key) + '"><span class="r2-dot" aria-hidden="true"></span><span class="r2-tab-label">' + esc(t.label) + '</span>' +
      (t.dirty ? '<span class="r2-flag r2-unsaved" title="Unsaved changes" aria-label="Unsaved changes"></span>' : '') +
      (t.referred ? '<span class="r2-flag r2-referred" title="Referred: payment link blocked" aria-label="Referred, payment blocked">&#9650;</span>' : '') +
      (t.stale ? '<span class="r2-flag r2-stale" title="Changed elsewhere. Click to refresh" aria-label="Changed elsewhere">&#8635;</span>' : '') +
      '</button><button type="button" class="r2-tab-close" data-r2="close" data-key="' + esc(t.key) + '" aria-label="Close tab ' + esc(t.label) + '">&times;</button></div>';
    return (
      '<div class="r2-strip" role="tablist" aria-label="Open records">' +
      '<button type="button" class="r2-tab-home' + (atHome ? ' is-active' : '') + '" data-r2="home">Search</button>' +
      visible.map(tab).join('') +
      (overflow.length ? '<details class="r2-more"><summary>+' + overflow.length + '</summary><div class="r2-more-list">' + overflow.map(t => '<button type="button" data-r2="activate" data-key="' + esc(t.key) + '" style="--tab-colour:' + t.colour + '"><span class="r2-dot"></span>' + esc(t.label) + '</button>').join('') + '</div></details>' : '') +
      '<button type="button" class="r2-tab-new" data-r2="new" aria-label="New application" title="New application">+</button>' +
      '<span class="r2-count' + (model.atWarning() ? ' is-warn' : '') + '" aria-live="polite">' + (model.atWarning() ? model.count() + ' of ' + CAP + ' tabs open' : '') + '</span></div>'
    );
  }

  function bannerHtml({ contact, membershipType, colour, referred = '', stage = '', icon = () => '' }) {
    if (!contact) return '';
    const name = text(contact.Full_Name || [contact.First_Name, contact.Last_Name].filter(Boolean).join(' ')) || 'this customer';
    const id = esc(contact.id);
    const btn = (action, label, ico, extra = '') => '<button type="button" class="button tiny secondary r2-banner-btn" data-action="' + action + '" data-entity="Contacts" data-id="' + id + '"' + extra + '>' + icon(ico) + ' ' + label + '</button>';
    return (
      '<div class="r2-banner" style="--tab-colour:' + (colour || colourFor(contact.id)) + '" aria-label="Acting for ' + esc(name) + '">' +
      '<div class="r2-banner-id"><small>Acting for</small><strong>' + esc(name) + '</strong>' +
      '<span>' + (stage ? '<b class="r2-chip">' + esc(stage) + '</b>' : '') + (membershipType ? '<b class="r2-chip">' + esc(membershipType) + '</b>' : '') + (referred ? '<b class="r2-chip r2-chip--danger" title="' + esc(referred) + '">&#9650; Referred: payment blocked</b>' : '') + esc(contact.Email || 'No email recorded') + ' &middot; ' + esc(contact.Mobile || contact.Phone || 'No phone recorded') + '</span></div>' +
      '<div class="r2-banner-actions">' + btn('note', 'Add note', 'sticky-note') + btn('task', 'Create task', 'list-todo') + btn('docs-open', 'Documents', 'folder-open') +
      '<button type="button" class="button tiny primary r2-banner-btn" data-action="new-application" data-id="' + id + '">New application</button></div></div>'
    );
  }

  function init(host, doc) {
    const d = doc || document;
    let local = null;
    try {
      local = window.localStorage;
    } catch (_) {
      local = null;
    }
    initChrome(host, d);
    const model = createTabs({ storage: local });
    const strip = d.getElementById('r2TabStrip');
    const toast = msg => {
      let el = d.getElementById('r2Toast');
      if (!el) {
        el = d.createElement('div');
        el.id = 'r2Toast';
        el.className = 'r2-toast';
        el.setAttribute('role', 'status');
        d.body.appendChild(el);
      }
      el.textContent = msg;
      el.classList.add('is-on');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('is-on'), 3200);
    };
    const flags = () => {
      const st = host.state;
      const j = st.journey;
      for (const t of model.all()) {
        const journeyOpen = Boolean(j && j.step >= 0 && j.contact && t.contactId && String(j.contact.id) === t.contactId);
        const draftOpen = Object.keys(st.reviewDrafts || {}).some(k => k.indexOf(t.key) === 0 && st.reviewDrafts[k] && Object.keys(st.reviewDrafts[k]).length);
        model.setDirty(t.key, (journeyOpen && journeyDirty(j)) || draftOpen);
        // A journey whose quote is referred (construction, staff rules, a declaration) marks that customer's tabs, as a referred policy does.
        const jq = journeyOpen && j.liveQuote && j.liveQuote.quote;
        const jr = Boolean(jq && (jq.blocked || (jq.staff && jq.staff.referral && jq.staff.referral.blocksPayment)));
        model.setReferred(t.key, jr || Boolean(t.referredRecord));
      }
    };
    const paint = () => {
      if (!strip) return;
      flags();
      strip.innerHTML = stripHtml(model, !model.active() || host.state.view !== 'overview' || !host.state.focus);
      strip.hidden = false;
      markExternal(d);
    };
    model.onChange(paint);
    // The server copy: only inside the CRM (where the staff API exists). If the feature is off or the call fails the browser copy is all there is.
    const sync = window.BGStaffApi ? createServerSync({ call: (a, b) => window.BGStaffApi.call(a, b) }) : null;
    if (sync) model.onChange(() => sync.schedule(model.exportState()));
    const opened = () => {
      const st = host.state;
      const f = st.focus;
      if (!f || !f.record) return paint();
      const r = f.record;
      const res = model.open({ entity: f.entity, id: r.id, label: tabLabel(f.entity, r, st.contact), contactId: st.contact ? st.contact.id : '', referred: isReferred(f.entity, r) });
      if (!res.ok && res.reason === 'cap') toast('Ten tabs are open. Close one to open another.');
      else if (res.warning && !res.existed) toast(model.count() + ' of ' + CAP + ' tabs open. Ten is the most.');
      if (res.ok) model.refreshed(res.tab.key);
      paint();
    };
    d.addEventListener('click', ev => {
      const el = ev.target.closest && ev.target.closest('[data-r2]');
      if (!el) return;
      const a = el.dataset.r2;
      if (a === 'activate') {
        if (host.autosave) host.autosave();
        const t = model.activate(el.dataset.key);
        if (t) host.select(t.entity, t.id);
      } else if (a === 'close') {
        if (model.needsConfirm(el.dataset.key) && !window.confirm('This tab has unsaved changes. Close it anyway?')) return;
        const next = model.close(el.dataset.key);
        if (next) host.select(next.entity, next.id);
        else host.go('overview');
      } else if (a === 'home') {
        if (host.autosave) host.autosave();
        host.go('overview');
      }
      else if (a === 'new') host.go('create');
    });
    // Restore: reopen the stored tabs without opening each record (they are fetched when focused). The first tab is focused.
    const restored = model.restore();
    paint();
    if (restored.length) toast('Restored ' + restored.length + ' tab' + (restored.length === 1 ? '' : 's') + '.');
    if (sync)
      sync.load().then(server => {
        if (!server) return;
        const pick = chooseRestore({ tabs: model.all(), savedAt: model.localSavedAt() }, server);
        if (pick.source === 'server') {
          const got = model.importList(server.tabs, server.activeKey);
          if (got.length) toast('Restored ' + got.length + ' tab' + (got.length === 1 ? '' : 's') + ' from your last session.');
        }
      });
    return { model, opened, paint, toast };
  }

  // Membership and Insurance share one sidebar item, "Memberships", with a type filter.
  function typeFilter(host, doc) {
    const d = doc || document;
    const el = d.getElementById('r2TypeFilter');
    if (!el) return;
    const v = host.state.view;
    const on = (v === 'membership' || v === 'insurance') && !host.state.focus;
    el.hidden = !on;
    if (!on) return;
    el.innerHTML = '<div class="r2-seg" role="group" aria-label="Type">' + [['membership', 'Memberships'], ['insurance', 'Insurance']].map(([k, l]) => '<button type="button" class="' + (v === k ? 'is-on' : '') + '" aria-pressed="' + (v === k) + '" data-r2-type="' + k + '">' + l + '</button>').join('') + '</div>';
  }
  function initChrome(host, doc) {
    const d = doc || document;
    d.addEventListener('click', ev => {
      const t = ev.target.closest && ev.target.closest('[data-r2-type]');
      if (t) host.go(t.dataset.r2Type === 'membership' ? 'membership' : 'insurance');
      const c = ev.target.closest && ev.target.closest('#r2Collapse');
      if (c) {
        const shell = d.getElementById('app');
        const collapsed = shell.classList.toggle('r2-collapsed');
        c.setAttribute('aria-expanded', String(!collapsed));
        try {
          window.localStorage.setItem('bg-staff-sidebar', collapsed ? '1' : '0');
        } catch (_) {
          /* the choice lasts for this session only */
        }
      }
    });
    try {
      if (window.localStorage.getItem('bg-staff-sidebar') === '1') {
        d.getElementById('app').classList.add('r2-collapsed');
        const c = d.getElementById('r2Collapse');
        if (c) c.setAttribute('aria-expanded', 'false');
      }
    } catch (_) {
      /* storage blocked */
    }
  }

  return { markExternal, EXTERNAL_SELECTOR, chooseRestore, createServerSync, journeyDirty, typeFilter, initChrome, colourFor, isReferred, createTabs, keyOf, stripHtml, bannerHtml, tabLabel, init, CAP, WARN_AT, STORE_KEY, STALE_MS, PALETTE };
});
