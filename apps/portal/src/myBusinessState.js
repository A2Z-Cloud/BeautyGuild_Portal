// My business (T12, PR #170): page logic kept apart from the component so it is tested without a browser.
import { formatDate } from './format.js';
import { validSocial } from './businessListingRules.js';

// With the business listings switch off the page sends the member home and reads nothing.
export const businessRedirect = enabled => (enabled ? null : '/');
export const shouldLoadBusinesses = enabled => enabled === true;

export const SOCIAL_MESSAGE = 'Enter Instagram and Facebook as a handle or an https link to that site.';

// The same Instagram and Facebook rule the server applies, checked before sending.
export function listingProblem(form) {
  if (!validSocial(form?.instagram, 'instagram') || !validSocial(form?.facebook, 'facebook')) return SOCIAL_MESSAGE;
  return '';
}

// The transport only passes server text through for our own 409 and 422 answers, whose wording is written for members
// (for example a lapsed or staff-unpublished registration). Anything else gets one safe message.
export function saveErrorMessage(error) {
  if ((error?.status === 409 || error?.status === 422) && typeof error.message === 'string' && error.message)
    return error.message;
  return 'We could not save your business details.';
}

export const listingLevelText = listing =>
  listing.level + ' listing' + (listing.enhancedUntil ? ' until ' + formatDate(listing.enhancedUntil) : '');

// The same Enhanced-and-within-term gate the server applies to adding a gallery photo (websiteMedia.js's
// resolveTarget, websiteSync.js's isEnhancedNow) - checked here too so the upload control itself is hidden rather
// than only refused after a failed attempt.
export const isListingEnhanced = (listing, today = new Date().toISOString().slice(0, 10)) =>
  listing?.level === 'Enhanced' && String(listing?.enhancedUntil || '') >= today;

// The CRM's search can miss a listing created a moment ago, so the list read straight after a save may not hold it.
// `created` is the save's own answer ({ id, listing }); its listing is added when the list lacks it.
export const withCreatedListing = (listings, created) => {
  const list = Array.isArray(listings) ? listings : [];
  const listing = created && created.listing;
  return listing && listing.id && !list.some(l => String(l.id) === String(listing.id)) ? [...list, listing] : list;
};
