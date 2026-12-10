# Website sync: the portal work (developer spec)

10 December 2026. For the developer building the portal side. The CRM side is in `crm-register-pack/` (PR 293). The mapping is already done (PR 294) and the post type settings are in the deploy allow-list (PR 292).

## 1. The flow

```
Member (portal) --save--> CRM (source of truth) --Deluge, signed--> POST /sync/website {module, id}
                                                                          |
                                           portal re-reads the CRM record, maps it, writes to WordPress
                                                                          |
                                         WordPress (display only) <-------+--> saves Website_ID and sync status back to the CRM
```

- Members only ever write to the **CRM**. WordPress is display only.
- The CRM never sends field values. It sends `{module, id}`; the portal reads the record itself.
- **Images are the one exception to "the CRM pushes".** The portal uploads the file to the WordPress media library at the moment of upload, and stores the returned **media id** on the CRM record. The sync then sends that id as an ACF image field.

## 2. Already built (do not redo)

| What | Where |
|---|---|
| Signed route `POST /sync/website` and `POST /sync/website/reconcile` | `websiteSyncRoute.js` |
| Mapping to ACF (register and listing), paid-only fields, 7 day hours, branch terms | `websiteSync.js` (PR 294) |
| Push on member save | `professionalRegister.js`, `businessListings.js` |
| Sync status fields on the CRM (`Website_ID`, `Website_Sync_Status`, `Website_Synced_On`, `Website_Sync_Error`) | CRM |
| WordPress media upload (`uploadToWordPressMedia`) | `wordpress.js`, used today only by the school image route `media.js` |

## 3. To build

### 3.1 Image upload route (the main piece)

A new signed-in route, for example `POST /portal/website-media`, modelled on `media.js`:

- Body `{ target, fileName, mimeType, dataBase64 }`. `target` is one of `register_photo`, `listing_logo`, `listing_gallery`.
- Same rules as `media.js`: PNG, JPEG or WEBP only, under 8MB, JSON limit 16mb.
- It must check the member **owns the record** (their own Register entry or Business Listing, via `req.portalContact`) and that the entry is allowed to edit (`assertCanEdit`). The paid-only check: `listing_gallery` needs an Enhanced listing within its term (same rule as `isEnhancedNow`).
- Upload with `uploadToWordPressMedia`. Do not accept a URL or an id from the client.
- **Store the media id on the CRM record** (section 4) in the same request, and return `{ mediaId, url }`. Writing the id to the CRM is what makes the CRM the source of truth.
- Replacing an image: upload the new file, save the new id, then delete the old WordPress media item (`DELETE /wp-json/wp/v2/media/<id>?force=true`). If the delete fails, log it and carry on: an orphan is harmless, a missing image is not.
- Removing an image: clear the id on the CRM, delete the media item, and push.
- Gallery: up to 4 ids, kept in order.
- Then call the existing push for the record so the website shows it at once.

Client: the My registration page gets a photo upload; My business gets logo and gallery uploads. Show the thumbnail from the returned `url` (store nothing but the id).

### 3.2 Use the ids in the mapping

`websiteSync.js` already reads `Photo` and `Logo` as a media id **only when the value is a plain number** (`mediaId()`). Change the source fields to the new media id fields (section 4) and add the gallery: `acf.gallery = [ids]` (max 4), `acf.logo`, `acf.therapist_photo`. Tests: extend W12 and W13.

### 3.3 Team links (`main_member` and `guild_members`)

The listing's `main_member` is the owner's register post, and `guild_members` are the other register posts. Both take **WordPress post ids** (the register entry's `Website_ID`). The portal reads the owner's `Website_ID` (and each team member's) when it builds the listing payload. If a member has no `Website_ID` yet, leave them out and let the nightly reconcile add them once the register post exists.

### 3.4 Treatments (`price_list`)

Parked until the Guild's Treatment ids are loaded (the CRM `Treatments` module is empty; `Treatment_ID` must hold the website `bg_treatment` term id, 105 terms). When loaded: `acf.price_list = [{ treatment, duration, price_type, price }]`.

### 3.5 Settings and go live

| Setting | Value |
|---|---|
| `PORTAL_WEBSITE_REGISTER_POST_TYPE` | `bg_register` |
| `PORTAL_WEBSITE_BUSINESS_POST_TYPE` | `business` |
| `WORDPRESS_BASE_URL`, `WORDPRESS_USERNAME` | already defaulted (paula356.sg-host.com, `BG A2ZCloud`) |
| `WORDPRESS_APP_PASSWORD` | the Guild or A2Z creates it in WordPress (Users, Profile, Application Passwords). Never in the repo |
| `PORTAL_WEBSITE_SYNC_ENABLED`, `WEBSITE_SYNC_SECRET` | already on in Development |

Add any new setting to `FLAG_NAMES` or `ALLOWED` in `deploy-functions.sh`, and to `feature-flags.env`, or the deploy drops it.

## 4. CRM fields to add (the CRM administrator)

Not yet created. Names are proposals: change them in one place (`websiteSync.js`) if different.

| Module | Field (API name) | Type | Holds |
|---|---|---|---|
| Register_Entries | `Photo_Media_ID` | Number | WordPress media id of the register photo |
| Business_Listings | `Logo_Media_ID` | Number | WordPress media id of the logo |
| Business_Listings | `Gallery_Media_IDs` | Text (comma separated, max 4) | Gallery media ids, in order |

The existing `Photo` and `Logo` file fields stay for staff to view. The media id fields are what the website uses.

## 5. Tests

| # | Test | Expect |
|---|---|---|
| P1 | Upload a PNG for the register photo | Media created, `Photo_Media_ID` saved, entry pushed with `acf.therapist_photo` |
| P2 | Replace the photo | New id saved, old media deleted |
| P3 | Upload a PDF, or a file over 8MB | Refused, nothing uploaded |
| P4 | Member uploads for someone else's listing | Refused (403), nothing uploaded |
| P5 | Simple listing uploads gallery | Refused. Enhanced within term: accepted, max 4 |
| P6 | WordPress is down during upload | Clear error, nothing saved on the CRM |
| P7 | Upload succeeds, CRM write fails | The new media is deleted again (no orphan), error shown |
| P8 | Lapsed member | Post goes to draft; images stay in WordPress (the post, not the media, is hidden) |
| P9 | Listing with an owner and a team | `main_member` and `guild_members` hold register post ids |
| P10 | Team member without `Website_ID` | Left out. Added on the next reconcile |
| P11 | Remove the logo | Id cleared on the CRM, media deleted, listing pushed |

## 6. Decisions still open

| # | Question | Who |
|---|---|---|
| 1 | Production WordPress address and the application password owner | Guild and A2Z |
| 2 | Are media items deleted on replace, or kept? (this spec deletes them) | Guild |
| 3 | Treatment ids loaded when? | Guild |
