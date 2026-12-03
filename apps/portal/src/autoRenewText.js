// Placeholder wording until the Guild and compliance send their final text (same text as the server's
// autoRenewText.js - auto-renewals-spec.md, section 10 item 1, section 16 Q1).
export const CONSENT_TEXT_VERSION = 'auto-renew-opt-out-placeholder-v1';
export const OPT_OUT_TEXT = Object.freeze({
  membership_annual:
    'Your membership renews automatically each year unless you tell us not to. Tick here if you do not want your membership to renew automatically.',
  membership_monthly:
    'Your membership renews automatically at the end of its term, and your monthly payments continue until then, unless you tell us not to. Tick here if you do not want your membership to renew automatically.',
  insurance_annual:
    'Your insurance renews automatically each year unless you tell us not to. Tick here if you do not want your policy to renew automatically.',
  insurance_monthly:
    'Your insurance renews automatically at the end of its term, and your monthly payments continue until then, unless you tell us not to. Tick here if you do not want your policy to renew automatically.',
});
export const optOutTextFor = (service, billing) =>
  OPT_OUT_TEXT[service + '_' + (billing === 'monthly' ? 'monthly' : 'annual')];
