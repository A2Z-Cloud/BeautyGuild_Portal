'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const uri = value => encodeURIComponent(String(value));
const ID = /^\d{10,25}$/;
const EDITABLE = new Set(['name', 'about', 'publicEmail', 'instagram', 'facebook', 'deliveryModes', 'areasCovered']);
const MODES = new Set(['Salon', 'Therapist home', 'Mobile']);
function clean(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !EDITABLE.has(key)))
    throw new HttpError(422, 'INVALID_LISTING', 'Check the business details and try again.');
  const name = String(body.name || '').trim();
  const about = String(body.about || '').trim();
  const email = String(body.publicEmail || '').trim();
  const instagram = String(body.instagram || '').trim();
  const facebook = String(body.facebook || '').trim();
  const areas = String(body.areasCovered || '').trim();
  const modes = body.deliveryModes || [];
  if (
    name.length < 3 ||
    name.length > 120 ||
    about.length > 5000 ||
    areas.length > 500 ||
    instagram.length > 200 ||
    facebook.length > 200 ||
    email.length > 160 ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    !Array.isArray(modes) ||
    modes.some(mode => !MODES.has(mode)) ||
    new Set(modes).size !== modes.length
  )
    throw new HttpError(422, 'INVALID_LISTING', 'Check the business details and try again.');
  return {
    Name: name,
    About: about,
    Public_Email: email,
    Instagram: instagram,
    Facebook: facebook,
    Delivery_Modes: modes,
    Areas_Covered: areas,
    Last_Edited_By: 'Portal',
  };
}
function map(row) {
  return {
    id: String(row.id),
    name: row.Name || '',
    about: row.About || '',
    publicEmail: row.Public_Email || '',
    instagram: row.Instagram || '',
    facebook: row.Facebook || '',
    deliveryModes: Array.isArray(row.Delivery_Modes) ? row.Delivery_Modes : [],
    areasCovered: row.Areas_Covered || '',
    level: row.Listing_Level || 'Simple',
    enhancedUntil: row.Enhanced_Until || null,
    staffUnpublished: row.Staff_Unpublish === true,
  };
}
function registerBusinessListingRoutes(
  app,
  { enabled, writesEnabled, entryModule, module, getCurrentUser, getCrmHeaders, crmApiDomain, fetchImpl = fetch },
) {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const writer = createCrmWriter({ getCrmHeaders, crmApiDomain, fetchImpl });
  const safe = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (error) {
      next(error);
    }
  };
  router.use(async (req, _res, next) => {
    try {
      if (!enabled || !entryModule || !module)
        throw new HttpError(503, 'BUSINESS_DISABLED', 'Business listings are not available yet.');
      req.portalContact = await resolveContact(req, call, await getCurrentUser(req));
      next();
    } catch (error) {
      next(error);
    }
  });
  async function ownerEntry(req) {
    const rows = await call(
      req,
      entryModule +
        '/search?criteria=' +
        uri('(Contact:equals:' + req.portalContact.id + ')') +
        '&fields=' +
        uri('Contact,Registration_Status,Staff_Unpublish'),
    );
    const own = rows.filter(row => String(row.Contact?.id) === String(req.portalContact.id));
    if (own.length > 1) throw new HttpError(409, 'DUPLICATE_ENTRY', 'The Guild needs to check your registration.');
    return own[0] || null;
  }
  async function listings(req, owner) {
    if (!owner) return [];
    const rows = await call(
      req,
      module +
        '/search?criteria=' +
        uri('(Owner:equals:' + owner.id + ')') +
        '&fields=' +
        uri(
          'Owner,Name,About,Public_Email,Instagram,Facebook,Delivery_Modes,Areas_Covered,Listing_Level,Enhanced_Until,Staff_Unpublish',
        ),
    );
    return rows.filter(row => String(row.Owner?.id) === String(owner.id));
  }
  router.get(
    '/',
    safe(async (req, res) => {
      const owner = await ownerEntry(req);
      res.json({ listings: (await listings(req, owner)).map(map) });
    }),
  );
  router.post(
    '/',
    safe(async (req, res) => {
      if (!writesEnabled)
        throw new HttpError(503, 'BUSINESS_WRITES_DISABLED', 'Business changes are not available yet.');
      const owner = await ownerEntry(req);
      if (!owner) throw new HttpError(409, 'REGISTRATION_REQUIRED', 'Activate your register entry first.');
      const id = await writer.create(req, module, { ...clean(req.body), Owner: owner.id });
      res.status(201).json({ id });
    }),
  );
  router.put(
    '/:id',
    safe(async (req, res) => {
      if (!writesEnabled)
        throw new HttpError(503, 'BUSINESS_WRITES_DISABLED', 'Business changes are not available yet.');
      if (!ID.test(req.params.id)) throw new HttpError(404, 'NOT_FOUND', 'Business listing not found.');
      const owner = await ownerEntry(req);
      const row = (await listings(req, owner)).find(item => String(item.id) === req.params.id);
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Business listing not found.');
      await writer.update(req, module, req.params.id, clean(req.body));
      res.json({ id: req.params.id });
    }),
  );
  app.use('/portal/business', router);
}
module.exports = { registerBusinessListingRoutes, clean, map };
