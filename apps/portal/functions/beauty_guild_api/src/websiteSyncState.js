'use strict';
// T15c: the three real CRM sync-state fields (Website_Sync_Status, Website_Synced_On, Website_Sync_Error - PR #226,
// staffRegister.js) and the retry/escalation design spec test W9 needs (professional-register-spec.md section 10,
// decision D12). Kept out of websiteSync.js (T15a) on purpose: that module's own header comment promises it never
// reads or writes these three fields itself - this module is what does, shared by every push call site
// (websiteSyncRoute.js's A9 route and its own nightly reconcile route, professionalRegister.js's pushEntryToWebsite,
// businessListings.js's pushListingToWebsite) so the write, and the escalation logic below, is written once rather
// than duplicated three or four times over.
//
// Only three CRM fields were ever provisioned for this (PR #226) - no fourth "attempt count" field exists, and none
// is assumed here. The attempt counter therefore lives inside Website_Sync_Error itself, as a small parseable
// prefix: "[attempt N] <message>". A successful push (Website_Sync_Error: null, syncSuccessFields below) or a staff
// manual retry (staffRegister.js's staffRetrySync, which already clears Website_Sync_Error to null) resets the
// counter to 0 for free - parseAttempt returns 0 for anything that is not its own prefix, including null/empty text.
const MAX_ATTEMPTS = 3;
const ATTEMPT_PREFIX = /^\[attempt (\d+)\]\s*/;
// Zoho date-time fields take an offset, not the trailing Z (confirmed live, 15 Dec 2026: Website_Synced_On rejected
// raw toISOString() with INVALID_DATA, so this combined write always failed and Website_ID never saved either - the
// second, independent cause of the live duplicate-entries report, 13-15 Dec 2026).
const crmDateTime = date => date.toISOString().replace(/\.\d{3}Z$/, '+00:00');

// 0 for a record that has never failed before (or whose counter was just cleared by a success or a staff retry).
function parseAttempt(errorText) {
  const match = ATTEMPT_PREFIX.exec(String(errorText == null ? '' : errorText));
  return match ? Number(match[1]) : 0;
}

// The next Website_Sync_Error text to write: the raw WordPress/CRM error message, tagged with the attempt number
// this failure now represents (parseAttempt's result on the CURRENT text, plus one - the caller does the adding).
function attemptErrorText(message, attempt) {
  return '[attempt ' + attempt + '] ' + String(message == null ? '' : message).trim();
}

// Every successful push (an upsert or an unpublish - anything syncToWebsite actually did; action !== 'skipped')
// writes the same three fields: Synced, stamped now, error cleared. Website_Synced_On is deliberately only ever
// touched here, never on a failure (recordSyncFailure below), so it always reflects the last time the record was
// genuinely confirmed in sync with WordPress (section 10's own field table) - and clearing Website_Sync_Error is
// what lets a later failure's attempt counter start again from 0, the same reset staff's manual retry already gets.
function syncSuccessFields(now) {
  return {
    Website_Sync_Status: 'Synced',
    Website_Synced_On: crmDateTime(new Date(now())),
    Website_Sync_Error: null,
  };
}

// A push attempt failed (the syncToWebsite call itself threw). currentStatus/currentError: the SAME record's own
// Website_Sync_Status/Website_Sync_Error fields, already read by the caller just before this attempt (never re-read
// here - every call site already has the row from the CRM read that happened just before the push) - so the
// attempt counter already recorded survives, and a record already sitting at Failed does not get a second CRM Note
// every time the nightly reconcile sweeps past it (W9's third case: a 4th/subsequent failure while already Failed).
//
// Below MAX_ATTEMPTS: Website_Sync_Status stays/returns to Pending - the "retried" state in W9. At MAX_ATTEMPTS it
// becomes Failed, and - only on the transition INTO Failed (currentStatus was not already 'Failed') - a CRM Note is
// created on the record, approximating the spec's "creates a staff task". No CRM Tasks-module integration exists
// anywhere else in this codebase to model exact field names on (checked staffAudit.js, the only other place this
// codebase creates a Note, and every other module in this function) - a Note, the same mechanism already proven and
// tested there, is used instead. This is a deliberate, flagged scope decision, not an oversight.
//
// Never throws: every push call site must still let WordPress being down flow into a logged-and-swallowed failure,
// never block the member's own save (section 10, Failures) - so if even this state write, or the Note, itself fails,
// it is logged here and swallowed too, exactly like the sync failure that triggered it.
async function recordSyncFailure({
  req,
  writer,
  module,
  id,
  currentStatus,
  currentError,
  message,
  now,
  log = () => {},
}) {
  const attempt = parseAttempt(currentError) + 1;
  const escalating = attempt >= MAX_ATTEMPTS;
  const status = escalating ? 'Failed' : 'Pending';
  try {
    await writer.update(req, module, id, {
      Website_Sync_Status: status,
      Website_Sync_Error: attemptErrorText(message, attempt),
    });
  } catch (err) {
    log(
      JSON.stringify({ event: 'website_sync_state_write_failed', module, id: String(id), message: err && err.message }),
    );
    return { status: null, attempt, escalated: false, noted: false };
  }
  let noted = false;
  if (escalating && currentStatus !== 'Failed') {
    try {
      await writer.create(req, 'Notes', {
        Note_Title: 'Website sync failed',
        Note_Content: [
          'This record could not be pushed to the website after ' + attempt + ' attempts and needs attention.',
          'Last error: ' + String(message == null ? '' : message).trim(),
          new Date(now()).toISOString(),
        ].join('\n'),
        $se_module: module,
        Parent_Id: { module: { api_name: module }, id: String(id) },
      });
      noted = true;
    } catch (err) {
      log(JSON.stringify({ event: 'website_sync_note_failed', module, id: String(id), message: err && err.message }));
    }
  }
  return { status, attempt, escalated: escalating, noted };
}

module.exports = { MAX_ATTEMPTS, parseAttempt, attemptErrorText, syncSuccessFields, recordSyncFailure };
