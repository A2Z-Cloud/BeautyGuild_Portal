'use strict';
// Staff version of My documents (documents.js): the list a customer sees for one of their records, and an upload on the customer's behalf into
// the same verified folder. The folder logic is the customer's own (createDocuments): the record must belong to the chosen Contact, and a
// sub-folder must be a real child of the record's WorkDrive folder. The customer's route has no upload, so the upload is new: it goes to the
// WorkDrive upload API (POST /workdrive/api/v1/upload, multipart) with the CRM-side connection, and is recorded as a CRM Note on the record.
const { HttpError } = require('./errors');
const { FOLDER } = require('./documents');
const { clean } = require('./staffAudit');

// The decoded size limit. The function's request body limit is not confirmed for large uploads, so this stays conservative.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const TYPES = new Map([
  ['application/pdf', 'pdf'],
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
]);
const fail = (message, code = 'INVALID_REQUEST', status = 422) => {
  throw new HttpError(status, code, message);
};
// A plain file name: no path, no control characters, kept to 120 characters and always ending in the extension its type allows.
function safeFileName(value, ext) {
  let name = String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .split(/[\\/]/)
    .pop()
    .replace(/[<>:"|?*]/g, '')
    .trim();
  name = name.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  if (!name) fail('Give the file a name.', 'INVALID_FILE');
  return name.slice(0, 110) + '.' + ext;
}

function createStaffDocuments({
  docs,
  staffContact,
  audit,
  workdriveApiDomain,
  getWorkdriveHeaders,
  fetchImpl = fetch,
}) {
  const target = body => {
    const kind = clean(body.kind || 'membership', 30);
    const id = clean(body.recordId || 'current', 30);
    return { kind, id, path: body.path ? clean(body.path, 400) : '' };
  };
  return {
    // query: contactId, kind (default membership), recordId (default current), path (a dot-separated folder path, as the customer's route takes).
    async staffDocumentsList(req, { contactId, query }) {
      const contact = await staffContact(req, contactId);
      const { kind, id, path } = target({ kind: query.kind, recordId: query.recordId, path: query.path });
      return {
        contact: { id: String(contact.id) },
        ...(await docs.listFor(req, { contactId: contact.id, kind, id, path })),
      };
    },
    // body: { contactId, kind?, recordId?, path?, fileName, mimeType, dataBase64, reason? }
    async staffDocumentUpload(req, { contactId, body, actor }) {
      const contact = await staffContact(req, contactId);
      const ext = TYPES.get(String(body.mimeType || ''));
      if (!ext) fail('Choose a PDF, PNG, JPEG or Word (docx) file.', 'INVALID_FILE');
      if (typeof body.dataBase64 !== 'string' || !body.dataBase64) fail('Choose a file to upload.', 'INVALID_FILE');
      const buffer = Buffer.from(body.dataBase64, 'base64');
      if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) fail('The file must be under 5MB.', 'INVALID_FILE');
      const name = safeFileName(body.fileName, ext);
      const { kind, id, path } = target(body);
      const root = await docs.authorisedRoot(req, contact.id, kind, id);
      if (!root) throw new HttpError(409, 'NO_FOLDER', 'This record has no documents folder yet.');
      const folder = await docs.verifiedFolder(req, root, path);
      if (!FOLDER.test(folder)) throw new HttpError(404, 'NOT_FOUND', 'Folder not found.');
      const form = new FormData();
      form.set('parent_id', folder);
      form.set('override-name-exist', 'false');
      form.set('filename', name);
      form.set('content', new Blob([buffer], { type: body.mimeType }), name);
      let response;
      try {
        // No Content-Type: fetch adds the multipart boundary itself.
        const { Authorization } = await getWorkdriveHeaders(req);
        response = await fetchImpl(workdriveApiDomain + '/workdrive/api/v1/upload', {
          method: 'POST',
          headers: { Authorization },
          body: form,
          signal: AbortSignal.timeout(30000),
        });
      } catch {
        throw new HttpError(502, 'DOCUMENT_UPLOAD_FAILED', 'The document store did not confirm the upload.');
      }
      const result = await response.json().catch(() => null);
      const fileId = String(result?.data?.[0]?.attributes?.resource_id || '');
      if (response.status === 409)
        throw new HttpError(409, 'NAME_IN_USE', 'A file with this name is already in the folder.');
      if (!response.ok || !FOLDER.test(fileId))
        throw new HttpError(502, 'DOCUMENT_UPLOAD_FAILED', 'The document store did not confirm the upload.');
      // The note hangs off the Contact, the customer the upload is for; the record the folder belongs to is named in its text.
      const auditNote = await audit.note(req, {
        module: 'Contacts',
        id: contact.id,
        title: 'Document uploaded',
        lines: [
          'File: ' + name + ' (' + buffer.length + ' bytes)',
          'Record: ' + kind + ' ' + id,
          'Folder: ' + folder,
          'File id: ' + fileId,
        ],
        actor,
        reason: body.reason,
      });
      return { contact: { id: String(contact.id) }, file: { id: fileId, name, folderId: folder }, auditNote };
    },
  };
}

module.exports = { createStaffDocuments, safeFileName, MAX_UPLOAD_BYTES };
