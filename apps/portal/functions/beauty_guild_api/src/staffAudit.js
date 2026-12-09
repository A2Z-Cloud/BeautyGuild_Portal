'use strict';
// The audit trail for staff actions taken on a customer's behalf (the same pattern as the staff insurance revision route in checkout.js).
// The CRM connection writes the record, so the CRM's own Modified_By is the connection's user, not the staff member. A CRM Note on the record
// says who did it, through which tool, and why. The change is already saved when the note is written, so a note that fails is logged and
// reported (auditNote: false), never turned into an error.
const clean = (value, max) =>
  String(value == null ? '' : value)
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);

function createStaffAudit({ crmWriter, now = Date.now, log = console.warn }) {
  // module/id: the record the note hangs off. lines: what changed, one per line. Returns true when the note was saved.
  async function note(req, { module, id, title, lines, actor, reason }) {
    try {
      await crmWriter.create(req, 'Notes', {
        Note_Title: clean(title, 120),
        Note_Content: [
          clean(title, 120) +
            ' by ' +
            clean(actor.name || 'Staff', 80) +
            ' (CRM user ' +
            actor.id +
            ') through the Staff Workspace.',
          ...(reason ? ['Reason: ' + clean(reason, 500)] : []),
          ...lines.map(l => clean(l, 500)),
          new Date(now()).toISOString(),
        ].join('\n'),
        // This CRM refuses a Note without $se_module (found 9 December: every audit note was failing, silently).
        $se_module: module,
        Parent_Id: { module: { api_name: module }, id: String(id) },
      });
      return true;
    } catch {
      log(JSON.stringify({ event: 'staff_audit_note_failed', staffUserId: actor.id, module, recordId: String(id) }));
      return false;
    }
  }
  return { note };
}

module.exports = { createStaffAudit, clean };
