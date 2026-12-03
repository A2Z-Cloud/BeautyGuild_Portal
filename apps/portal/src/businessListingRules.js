// Business listing field rules (T12, PR #170 section 3), kept in step with the server's own copy
// (functions/beauty_guild_api/src/businessListingRules.js). businessListingRules.test.js checks both copies agree.

// From PR #170 section 3.
export const ABOUT_MAX = 5000;
export const AREAS_MAX = 500;
// Provisional, not from PR #170: the Directory Specification (Q8) has not been received. Review these once it is.
export const NAME_MIN = 3;
export const NAME_MAX = 120;
export const EMAIL_MAX = 160;
export const SOCIAL_MAX = 200;

const SOCIAL_HOSTS = { instagram: 'instagram.com', facebook: 'facebook.com' };
const HANDLE = /^@?[A-Za-z0-9._-]{1,50}$/;

// Instagram and Facebook: empty, a handle (with or without @), or an https link on that network's own domain.
// Any other scheme (javascript:, http:, data: and so on) or domain is refused.
export function validSocial(value, network) {
  const text = String(value || '').trim();
  if (!text) return true;
  if (text.length > SOCIAL_MAX) return false;
  if (HANDLE.test(text)) return true;
  let url;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const domain = SOCIAL_HOSTS[network];
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    Boolean(domain) &&
    (host === domain || host.endsWith('.' + domain))
  );
}
