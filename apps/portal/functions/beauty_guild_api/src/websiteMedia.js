'use strict';
// The website sync image upload (docs/delivery/website-sync-portal-spec.md, section 3.1): the one exception to "the
// CRM pushes" (section 1) - the portal uploads the file to the WordPress media library itself, at the moment of
// upload, and stores the returned media id on the CRM record. Modelled on media.js's own upload route (the school
// image upload): the same body size limit, mime-type allow-list, and safe/handle wrapper pattern, mounted instead at
// /portal/website-media. Gated on the existing config.websiteSyncEnabled switch - the spec's "Dependencies, in
// order" table treats this as part of the one website-sync feature, so there is no separate on/off setting here.
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const { uploadToWordPressMedia, deleteWordPressMedia } = require('./wordpress');
const { isEnhancedNow } = require('./websiteSync');
const { REGISTER_SYNC_FIELDS, byOldestId, pushEntryToWebsite } = require('./professionalRegister');
const { ID, LISTING_FIELDS, assertCanEdit, pushListingToWebsite } = require('./businessListings');

const uri = value => encodeURIComponent(String(value));
const fail = (message, status = 422, code = 'INVALID_REQUEST') => {
  throw new HttpError(status, code, message);
};
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const TARGETS = new Set(['register_photo', 'listing_logo', 'listing_gallery']);
const GALLERY_MAX = 4;
// ownerEntry's own search needs Contact (to filter to the caller's own row) and Membership (unused here) on top of
// REGISTER_SYNC_FIELDS, the exact same way professionalRegister.js's own ENTRY_FIELDS is built - REGISTER_SYNC_FIELDS
// alone has every mapping/eligibility field (including Photo_Media_ID) but not Contact itself.
const OWNER_FIELDS = 'Contact,' + REGISTER_SYNC_FIELDS;

function toMediaId(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
// Gallery_Media_IDs is a plain comma-separated text field (section 4) - kept here as an array of its (string) parts,
// in order, so a removal can drop just the one id and rejoin the rest without disturbing their order.
function parseGallery(value) {
  return String(value || '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
}

function registerWebsiteMediaRoutes(
  app,
  {
    enabled,
    entryModule,
    listingModule,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain,
    fetchImpl = fetch,
    now = Date.now,
    config = {},
    log = console.log,
  },
) {
  const router = express.Router();
  // base64 inflates a file by about a third, so this needs real headroom over MAX_IMAGE_BYTES (8MB decoded) for our
  // own, clearer size check below to be what rejects an oversized image, not body-parser's own limit - the same
  // reasoning, and the same limit, as media.js.
  router.use(express.json({ limit: '16mb' }));
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const writer = createCrmWriter({ getCrmHeaders, crmApiDomain, fetchImpl });
  // The dependency bag pushEntryToWebsite/pushListingToWebsite need, built once here (section 3.1: "call the
  // existing push for the record so the website shows it at once").
  const syncDeps = { call, writer, config, fetchImpl, now, log };
  const wpDeps = () => ({
    baseUrl: config.wordpressBaseUrl,
    username: config.wordpressUsername,
    appPassword: config.wordpressAppPassword,
    fetchImpl,
  });
  const handle = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  router.use(async (req, _res, next) => {
    try {
      if (!enabled || !entryModule)
        throw new HttpError(503, 'WEBSITE_MEDIA_DISABLED', 'Website image uploads are not available yet.');
      req.portalContact = await resolveContact(req, call, await getCurrentUser(req));
      next();
    } catch (e) {
      next(e);
    }
  });

  // The caller's own activated Register_Entries row (as in professionalRegister.js's ownEntry/businessListings.js's
  // ownerEntry): a register photo belongs to the member's own entry, a listing logo/gallery to one of their own
  // listings, so every target starts here. The oldest of two entries is used rather than trapping the member, the
  // same rule both of those modules already use.
  async function ownerEntry(req) {
    const contactId = String(req.portalContact.id);
    const rows = await call(
      req,
      entryModule + '/search?criteria=' + uri('(Contact:equals:' + contactId + ')') + '&fields=' + uri(OWNER_FIELDS),
    );
    const owned = rows.filter(row => String(row.Contact?.id) === contactId).sort(byOldestId);
    return owned[0] || null;
  }
  async function ownListing(req, owner, listingId) {
    const rows = await call(
      req,
      listingModule +
        '/search?criteria=' +
        uri('(Listing_Owner:equals:' + owner.id + ')') +
        '&fields=' +
        uri(LISTING_FIELDS),
    );
    return rows.find(row => String(row.Listing_Owner?.id) === String(owner.id) && String(row.id) === String(listingId));
  }
  // Resolves target + listingId down to the owner row (and, for a listing target, the listing row), applying every
  // ownership and plan gate section 3.1 asks for before any upload or CRM write is attempted. requireEnhanced is
  // false for a gallery removal (DELETE): a listing that has since lapsed out of Enhanced can still clean up its own
  // gallery - the cap and the plan gate below are about ADDING a 5th photo, not about losing access to the 4 already there.
  async function resolveTarget(req, target, listingId, { requireEnhanced = true } = {}) {
    const owner = await ownerEntry(req);
    if (target === 'register_photo') {
      if (!owner) throw new HttpError(409, 'REGISTRATION_REQUIRED', 'Activate your register entry first.');
      return { owner, listing: null };
    }
    assertCanEdit(owner);
    if (!listingModule) throw new HttpError(503, 'BUSINESS_DISABLED', 'Business listings are not available yet.');
    if (!ID.test(String(listingId || ''))) fail('A listingId is required.');
    const listing = await ownListing(req, owner, listingId);
    if (!listing) throw new HttpError(404, 'NOT_FOUND', 'Business listing not found.');
    if (target === 'listing_gallery' && requireEnhanced) {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (!isEnhancedNow(listing, today))
        throw new HttpError(422, 'LISTING_NOT_ENHANCED', 'Upgrade to Enhanced to add gallery photos.');
    }
    return { owner, listing };
  }

  router.post(
    '/',
    handle(async (req, res) => {
      const { target, listingId, fileName, mimeType, dataBase64 } = req.body || {};
      if (!TARGETS.has(target)) fail('target must be register_photo, listing_logo or listing_gallery.');
      if (!ALLOWED_MIME_TYPES.has(mimeType)) fail('Choose a PNG, JPEG or WEBP image.');
      if (typeof dataBase64 !== 'string' || !dataBase64) fail('Choose a file to upload.');
      const buffer = Buffer.from(dataBase64, 'base64');
      if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) fail('The image must be under 8MB. Please try again.');

      const { owner, listing } = await resolveTarget(req, target, listingId);

      // The current count must be checked BEFORE the upload (section 3.1: "nothing uploaded in that case"), and the
      // existing single-value id read now so a replace can delete the OLD WordPress item after the new one is safely
      // saved on the CRM (section 3.1's replace order), never before.
      let oldMediaId = null;
      let currentGallery = [];
      if (target === 'register_photo') oldMediaId = toMediaId(owner.Photo_Media_ID);
      else if (target === 'listing_logo') oldMediaId = toMediaId(listing.Logo_Media_ID);
      else {
        currentGallery = parseGallery(listing.Gallery_Media_IDs);
        if (currentGallery.length >= GALLERY_MAX)
          throw new HttpError(409, 'GALLERY_FULL', 'This listing already has the maximum of 4 gallery photos.');
      }

      const defaultName = target + '-' + (target === 'register_photo' ? owner.id : listing.id);
      const media = await uploadToWordPressMedia(
        wpDeps(),
        buffer,
        fileName ? String(fileName).slice(0, 80) : defaultName,
        mimeType,
      );

      const crmModule = target === 'register_photo' ? entryModule : listingModule;
      const crmId = target === 'register_photo' ? owner.id : listing.id;
      const fields =
        target === 'register_photo'
          ? { Photo_Media_ID: media.id, Last_Edited_By: 'Portal' }
          : target === 'listing_logo'
            ? { Logo_Media_ID: media.id, Last_Edited_By: 'Portal' }
            : { Gallery_Media_IDs: [...currentGallery, String(media.id)].join(','), Last_Edited_By: 'Portal' };

      try {
        await writer.update(req, crmModule, crmId, fields);
      } catch (err) {
        // The upload already happened: a CRM write failure here must not leave an orphaned WordPress media item
        // behind (spec test P7). Best-effort per Part 1 - a failed cleanup delete is logged and swallowed, the
        // original CRM error is what reaches the caller either way.
        const deleted = await deleteWordPressMedia(wpDeps(), media.id);
        if (!deleted.ok) log(JSON.stringify({ event: 'website_media_cleanup_failed', target, mediaId: media.id }));
        throw err;
      }

      // Replacing a single-value image (section 3.1): the new id is already safely saved, so the old WordPress item
      // is now deleted best-effort - an orphan left behind on a delete failure is harmless (Part 1), logged and
      // swallowed, never surfaced as an upload failure.
      if (oldMediaId != null && oldMediaId !== media.id) {
        const deleted = await deleteWordPressMedia(wpDeps(), oldMediaId);
        if (!deleted.ok) log(JSON.stringify({ event: 'website_media_delete_failed', target, mediaId: oldMediaId }));
      }

      // The existing push for the record, so the website shows the new image at once (section 3.1) - never blocks
      // the response either way, since pushEntryToWebsite/pushListingToWebsite already log-and-swallow any failure.
      if (target === 'register_photo') {
        await pushEntryToWebsite(req, syncDeps, entryModule, {
          id: owner.id,
          record: { ...owner, Photo_Media_ID: media.id },
        });
      } else {
        await pushListingToWebsite(req, syncDeps, listingModule, owner, listing.id);
      }

      res.json({ mediaId: media.id, url: media.url });
    }),
  );

  router.delete(
    '/:target',
    handle(async (req, res) => {
      const { target } = req.params;
      if (!TARGETS.has(target)) throw new HttpError(404, 'NOT_FOUND', 'Unknown image target.');
      const listingId = req.query.listingId;
      if (target !== 'register_photo' && !listingId) fail('listingId is required.');
      if (target === 'listing_gallery' && !req.query.mediaId) fail('mediaId is required.');

      const { owner, listing } = await resolveTarget(req, target, listingId, { requireEnhanced: false });

      if (target === 'register_photo') {
        const oldId = toMediaId(owner.Photo_Media_ID);
        if (oldId == null) return res.json({ ok: true });
        await writer.update(req, entryModule, owner.id, { Photo_Media_ID: null, Last_Edited_By: 'Portal' });
        const deleted = await deleteWordPressMedia(wpDeps(), oldId);
        if (!deleted.ok) log(JSON.stringify({ event: 'website_media_delete_failed', target, mediaId: oldId }));
        await pushEntryToWebsite(req, syncDeps, entryModule, {
          id: owner.id,
          record: { ...owner, Photo_Media_ID: null },
        });
        return res.json({ ok: true });
      }

      if (target === 'listing_logo') {
        const oldId = toMediaId(listing.Logo_Media_ID);
        if (oldId == null) return res.json({ ok: true });
        await writer.update(req, listingModule, listing.id, { Logo_Media_ID: null, Last_Edited_By: 'Portal' });
        const deleted = await deleteWordPressMedia(wpDeps(), oldId);
        if (!deleted.ok) log(JSON.stringify({ event: 'website_media_delete_failed', target, mediaId: oldId }));
        await pushListingToWebsite(req, syncDeps, listingModule, owner, listing.id);
        return res.json({ ok: true });
      }

      // listing_gallery: remove just the one id, keeping the others in order (section 3.1).
      const removeId = toMediaId(req.query.mediaId);
      if (removeId == null) fail('mediaId must be a WordPress media id.');
      const current = parseGallery(listing.Gallery_Media_IDs);
      if (!current.some(id => Number(id) === removeId))
        throw new HttpError(404, 'NOT_FOUND', 'That gallery photo was not found.');
      const remaining = current.filter(id => Number(id) !== removeId);
      await writer.update(req, listingModule, listing.id, {
        Gallery_Media_IDs: remaining.join(','),
        Last_Edited_By: 'Portal',
      });
      const deleted = await deleteWordPressMedia(wpDeps(), removeId);
      if (!deleted.ok) log(JSON.stringify({ event: 'website_media_delete_failed', target, mediaId: removeId }));
      await pushListingToWebsite(req, syncDeps, listingModule, owner, listing.id);
      res.json({ ok: true });
    }),
  );

  app.use('/portal/website-media', router);
}

module.exports = { registerWebsiteMediaRoutes };
