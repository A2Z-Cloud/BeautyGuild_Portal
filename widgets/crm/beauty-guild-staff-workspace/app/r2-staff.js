/* Staff Workspace Round 2, phase C (W4): the staff-only rules on the insurance questions. Pure logic, no DOM, so the node tests run it.
 * The browser shows these as a live preview and a guide. It NEVER decides an outcome: the quote route resolves the chosen material ids against the
 * CRM list itself, and the result and referral reasons shown after a quote come from that response. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BGR2Staff = api;
})(this, function () {
  'use strict';
  const text = v => (v == null ? '' : String(v).trim());
  const yes = v => v === true || v === 'yes' || v === 'true' || v === 'Yes';
  const list = v => (Array.isArray(v) ? v : v ? [v] : []);

  /* ---- Construction (D5, D7, P1) ---- */
  const OUTCOMES = ['Standard', 'Non standard', 'Refer', 'Decline'];
  const RANK = { Standard: 1, 'Non standard': 2, Refer: 3, Decline: 4 };
  const RESULT_BY_OUTCOME = { Standard: 'Standard', 'Non standard': 'Non standard', Refer: 'Referred', Decline: 'Declined' };
  const CHIP_TONE = { Standard: 'ok', 'Non standard': 'warn', Refer: 'danger', Decline: 'danger' };
  // Composite panels need an insulation answer. These four count as standard; anything else is a Refer (the portal's own list).
  const STANDARD_INSULATION = ['Rockwool', 'Mineral wool', 'Glass fibre', 'Asbestos'];
  const INSULATION_VALUES = [...STANDARD_INSULATION, 'PUR', 'PIR', 'EPS', 'Other', 'Not known'];
  const ticked = v => v === true || v === 'true' || v === 'Yes' || v === 'yes';
  const outcomeOf = v => (OUTCOMES.includes(v) ? v : 'Refer');
  const needsInsulation = row => Boolean(row) && ticked(row.Needs_Insulation_Check);

  // Asked only where the portal asks it (insurance.js constructionAsked): premises cover chosen and more than 15% non-standard.
  function constructionAsked(a) {
    const salon = isSalonRoute(a);
    const covered = salon ? yes(a.insContents) || a.insContents === 'yes' : Number(a.insEquipmentTier) > 0;
    return Boolean(covered) && a.insStandardConstruction === 'no' && a.insNonStandardOver15 === 'yes';
  }
  // The drop-down options for one side, from the CRM rows: active only, in Sort_Order then name, each with its outcome chip.
  function materialOptions(rows, side) {
    return list(rows)
      .filter(r => r && text(r.Applies_To) === side && ticked(r.Active))
      .sort((x, y) => (Number(x.Sort_Order) || 9999) - (Number(y.Sort_Order) || 9999) || text(x.Name).localeCompare(text(y.Name)))
      .map(r => ({ value: String(r.id), label: text(r.Name), outcome: outcomeOf(r.Outcome), tone: CHIP_TONE[outcomeOf(r.Outcome)], needsInsulation: needsInsulation(r) }));
  }
  function partOutcome(row, insulation) {
    const base = outcomeOf(row && row.Outcome);
    if (!needsInsulation(row)) return { outcome: base, note: '' };
    if (!insulation) return { outcome: 'Refer', note: 'insulation not stated' };
    return STANDARD_INSULATION.includes(insulation) ? { outcome: 'Standard', note: insulation } : { outcome: 'Refer', note: insulation };
  }
  const insulationValue = raw => {
    const v = text(raw).toLowerCase();
    return v ? INSULATION_VALUES.find(x => x.toLowerCase() === v) || 'Not known' : '';
  };
  // A PREVIEW of the result from the two CRM rows, the same rule the portal applies (worse wins: Decline, Refer, Non standard, Standard). The
  // quote route works it out again from the ids; what the quote returns is what the review shows.
  function previewConstruction(wall, roof, wallInsulation = '', roofInsulation = '') {
    if (!wall || !roof) return null;
    const parts = [
      { side: 'Wall', row: wall, ...partOutcome(wall, insulationValue(wallInsulation)) },
      { side: 'Roof', row: roof, ...partOutcome(roof, insulationValue(roofInsulation)) },
    ];
    const outcome = parts.reduce((w, p) => (RANK[p.outcome] > RANK[w] ? p.outcome : w), 'Standard');
    return { outcome, result: RESULT_BY_OUTCOME[outcome], nonStandard: outcome !== 'Standard', blocksPayment: outcome === 'Refer' || outcome === 'Decline', parts: parts.map(p => ({ side: p.side, name: text(p.row.Name), outcome: p.outcome, note: p.note })) };
  }
  const RESULT_MESSAGE = {
    Standard: 'Standard construction. Priced as standard.',
    'Non standard': 'Non standard construction. The quote carries on at the non-standard rate.',
    Referred: 'Referred. The quote continues, but payment is blocked until a manager clears the referral.',
    Declined: 'Declined. The quote continues, but payment is blocked until a manager clears the referral.',
  };
  const resultLine = result => ({ result, tone: result === 'Standard' ? 'ok' : result === 'Non standard' ? 'warn' : 'danger', message: RESULT_MESSAGE[result] || '' });

  /* ---- Employees and subcontractors: up to 10, approval from the fifth ---- */
  const MAX_PEOPLE_STAFF = 10;
  const APPROVAL_FROM = 5;
  const APPROVAL_TEXT = 'Please ensure you have had approval from management and Hiscox before adding another employee or subcontractor to this policy';
  // May another person be added? The cap is a hard stop; from the fifth a pop-up asks every time.
  function addPerson(count) {
    if (count >= MAX_PEOPLE_STAFF) return { ok: false, reason: 'No more than ' + MAX_PEOPLE_STAFF + ' named people can be added.' };
    return { ok: true, needsPopup: count + 1 >= APPROVAL_FROM };
  }
  const peopleCount = a => list(a.insNamedPeople).length;
  const approvalNeeded = a => yes(a.insNamedPeopleCover) && peopleCount(a) >= APPROVAL_FROM;
  // The approval confirmation and reference the payment needs from the fifth person (P2: insExtraStaffApproval, insApprovalReference).
  function approvalIssue(a) {
    if (!approvalNeeded(a)) return '';
    if (!yes(a.insExtraStaffApproval)) return 'Confirm you have approval from management and Hiscox for the extra people.';
    if (!text(a.insApprovalReference)) return 'Enter the approval reference.';
    return '';
  }

  /* ---- Salon route, wage roll, salons, equipment address ---- */
  const isSalonRoute = a => a.insRoute === 'salon' || list(a.insWorking).includes('insSalon') || list(a.working).includes('insSalon');
  // A wage roll over £125,000 is accepted for a staff member and flagged for review, not refused (P2).
  const wageRollFlag = a => isSalonRoute(a) && (yes(a.insWageRollOver125k) || Number(a.insWageRoll) > 125000);
  const WAGE_ROLL_FLAG_TEXT = 'A wage roll over £125,000 is flagged for review by a manager and Hiscox. The quote continues; payment is blocked until it is cleared.';
  const salonCount = a => Math.floor(Number(a.insSalonCount) || 0);
  // Two or three salons: an address for each extra salon. More than three cannot be quoted (the portal stop stays).
  const extraSalonsNeeded = a => (isSalonRoute(a) && salonCount(a) >= 2 && salonCount(a) <= 3 ? salonCount(a) - 1 : 0);
  const salonStop = a => isSalonRoute(a) && salonCount(a) > 3;
  const equipmentAddressNeeded = a => !isSalonRoute(a) && Number(a.insEquipmentTier) > 0 && a.insMultipleAddresses === 'yes';
  const addressOk = x => Boolean(x && text(x.l1) && text(x.postcode));
  const cleanAddr = x => ({ l1: text(x && x.l1), l2: text(x && x.l2), town: text(x && x.town), county: text(x && x.county), postcode: text(x && x.postcode), country: text(x && x.country) });
  function addressIssues(a) {
    const out = [];
    const n = extraSalonsNeeded(a);
    const salons = list(a.insExtraSalons);
    for (let i = 0; i < n; i += 1) if (!addressOk(salons[i])) out.push('Enter the address of additional salon ' + (i + 1) + '.');
    if (equipmentAddressNeeded(a) && !addressOk(a.insEquipmentAddress)) out.push('Enter the second address where the equipment is kept.');
    return out;
  }

  /* ---- Limits at the point of typing ---- */
  // A field's hard limit, from the portal definitions (stopAbove or max). Returned as soon as the value is entered; the entry is refused, not clamped.
  function limitIssue(field, value) {
    if (!field || value === '' || value == null) return '';
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    if (field.stopAbove !== undefined && n > field.stopAbove) return text(field.stopMessage) || 'This is above the most the policy can take.';
    if (field.type === 'number' && field.max !== undefined && n > field.max) return 'The most that can be entered here is ' + field.max + '.';
    return '';
  }
  // The portal's stop messages with the one a staff member may pass removed: a wage roll over £125,000. Everything else still stops.
  function staffStops(stopFn, a) {
    const all = stopFn(a);
    if (!isSalonRoute(a) || !yes(a.insWageRollOver125k)) return all;
    const without = stopFn({ ...a, insWageRollOver125k: 'no' });
    return all.filter(m => without.includes(m));
  }

  /* ---- Declarations answered No ---- */
  // The portal's radios are agree or disagree; disagree is the answer the function does not expect, so it is a referral.
  function declarationIssues(a, statements) {
    const out = [];
    for (let i = 0; i < (statements || []).length; i += 1) if (a['insDecl' + (i + 1)] === 'disagree') out.push({ index: i, statement: statements[i] });
    return out;
  }

  /* ---- What staff add to the request ---- */
  // The extra answers the staff routes read (P1 and P2). The material ids go; an outcome never does.
  function staffRequestFields(a) {
    const out = {};
    if (constructionAsked(a) && text(a.insWallMaterial) && text(a.insRoofMaterial)) {
      out.insWallMaterial = text(a.insWallMaterial);
      out.insRoofMaterial = text(a.insRoofMaterial);
      if (text(a.insWallInsulation)) out.insWallInsulation = text(a.insWallInsulation);
      if (text(a.insRoofInsulation)) out.insRoofInsulation = text(a.insRoofInsulation);
    }
    if (approvalNeeded(a)) {
      out.insExtraStaffApproval = yes(a.insExtraStaffApproval);
      out.insApprovalReference = text(a.insApprovalReference).slice(0, 100);
    }
    const n = extraSalonsNeeded(a);
    if (n) out.insExtraSalons = list(a.insExtraSalons).slice(0, n).map(cleanAddr);
    if (equipmentAddressNeeded(a)) out.insEquipmentAddress = cleanAddr(a.insEquipmentAddress);
    return out;
  }

  /* ---- What the quote says (P1, P2 response: quote.staff) ---- */
  function staffQuoteView(q) {
    const s = q && q.staff;
    if (!s) return null;
    return { construction: s.construction ? { ...s.construction, line: resultLine(s.construction.result) } : null, reasons: (s.referral && s.referral.reasons) || [], blocksPayment: Boolean(s.referral && s.referral.blocksPayment), extraPremises: s.extraPremises || [] };
  }

  return { OUTCOMES, CHIP_TONE, STANDARD_INSULATION, INSULATION_VALUES, constructionAsked, materialOptions, needsInsulation, previewConstruction, insulationValue, resultLine, RESULT_MESSAGE, MAX_PEOPLE_STAFF, APPROVAL_FROM, APPROVAL_TEXT, addPerson, peopleCount, approvalNeeded, approvalIssue, isSalonRoute, wageRollFlag, WAGE_ROLL_FLAG_TEXT, extraSalonsNeeded, salonStop, equipmentAddressNeeded, addressIssues, limitIssue, staffStops, declarationIssues, staffRequestFields, staffQuoteView, cleanAddr };
});
