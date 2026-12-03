'use strict';
// Placeholder wording until the Guild and compliance send their final text (auto-renewals-spec.md, section 10 item 1:
// four product/frequency variants, section 16 Q1 - this blocks going live, not building). Changing the text and
// version here is the only change needed, same pattern as membershipDecision.js's INTERNATIONAL_NO_INSURANCE_TEXT.
const CONSENT_TEXT_VERSION = 'auto-renew-opt-out-placeholder-v1';
const OPT_OUT_TEXT = Object.freeze({
  membership_annual:
    'Your membership renews automatically each year unless you tell us not to. Tick here if you do not want your membership to renew automatically.',
  membership_monthly:
    'Your membership renews automatically at the end of its term, and your monthly payments continue until then, unless you tell us not to. Tick here if you do not want your membership to renew automatically.',
  insurance_annual:
    'Your insurance renews automatically each year unless you tell us not to. Tick here if you do not want your policy to renew automatically.',
  insurance_monthly:
    'Your insurance renews automatically at the end of its term, and your monthly payments continue until then, unless you tell us not to. Tick here if you do not want your policy to renew automatically.',
});
const optOutTextFor = (service, billing) =>
  OPT_OUT_TEXT[service + '_' + (billing === 'monthly' ? 'monthly' : 'annual')];
module.exports = { CONSENT_TEXT_VERSION, OPT_OUT_TEXT, optOutTextFor };
