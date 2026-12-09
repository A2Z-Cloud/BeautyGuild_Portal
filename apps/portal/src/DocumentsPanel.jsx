import React, { useEffect, useState } from 'react';
import { ChevronRight, FileText, Folder } from 'lucide-react';
import { portalApi, INTEGRATIONS } from './services/api.js';
import { Notice } from './UiParts.jsx';
import { timeAgo } from './timeAgo.js';

// The folder browser for one record's WorkDrive folder. `stack` holds the folders opened so far, for the breadcrumb.
export function DocumentsPanel({ kind, id, title = 'Documents', hideWhenEmpty = false }) {
  const [stack, setStack] = useState([]),
    [data, setData] = useState({ loading: true, items: [], error: '', message: '', empty: false });
  const value = stack.map(f => f.id).join('.');
  useEffect(() => {
    if (!INTEGRATIONS.workdrive) return;
    let active = true;
    setData({ loading: true, items: [], error: '', message: '', empty: false });
    portalApi
      .getDocuments(kind, id, value)
      .then(
        x =>
          active &&
          setData({
            loading: false,
            items: x.items || [],
            error: '',
            message: x.message || '',
            empty: Boolean(x.empty),
          }),
      )
      .catch(e => active && setData({ loading: false, items: [], error: e.message, message: '', empty: false }));
    return () => {
      active = false;
    };
  }, [kind, id, value]);
  // A secondary folder (one policy among several on My documents) shows nothing until it has files, and nothing if it cannot be read.
  if (hideWhenEmpty && INTEGRATIONS.workdrive && (data.loading || data.error || (!data.items.length && !stack.length)))
    return null;
  if (!INTEGRATIONS.workdrive)
    return (
      <Notice title="Documents coming soon">You will be able to view and download your documents here soon.</Notice>
    );
  return (
    <section className="surface padded">
      <h2>{title}</h2>
      {stack.length > 0 && (
        <nav className="doc-crumbs" aria-label="Folder">
          <ol>
            <li>
              <button type="button" className="doc-crumb" onClick={() => setStack([])}>
                Documents
              </button>
            </li>
            {stack.map((f, i) => (
              <li key={f.id}>
                <ChevronRight size={14} aria-hidden="true" />
                {i === stack.length - 1 ? (
                  <span className="doc-crumb current" aria-current="page">
                    {f.name}
                  </span>
                ) : (
                  <button type="button" className="doc-crumb" onClick={() => setStack(s => s.slice(0, i + 1))}>
                    {f.name}
                  </button>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {data.loading ? (
        <p role="status">Loading documents…</p>
      ) : data.error ? (
        <Notice title="Documents unavailable">{data.error}</Notice>
      ) : data.items.length ? (
        <div className="doc-grid">
          {data.items.map(x => {
            const modified = timeAgo(x.modifiedTimeMs) || x.modifiedAt || '';
            const body = (
              <>
                <span className="doc-icon">
                  {x.isFolder ? <Folder size={24} aria-hidden="true" /> : <FileText size={24} aria-hidden="true" />}
                </span>
                <strong title={x.name}>{x.name}</strong>
                {modified && <span className="doc-meta">Modified {modified}</span>}
              </>
            );
            return x.isFolder ? (
              <button
                type="button"
                className="doc-card"
                key={x.id}
                onClick={() => setStack(s => [...s, { id: x.id, name: x.name }])}
              >
                {body}
              </button>
            ) : (
              <div className="doc-card" key={x.id}>
                {body}
                <span className="doc-actions">
                  <a
                    className="doc-action"
                    href={portalApi.getDocumentDownloadUrl(kind, id, x.id, value, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open
                  </a>
                  <a className="doc-action primary" href={portalApi.getDocumentDownloadUrl(kind, id, x.id, value)}>
                    Download
                  </a>
                </span>
              </div>
            );
          })}
        </div>
      ) : data.empty ? (
        <p>Nothing has been added to this folder yet.</p>
      ) : (
        <p>{data.message || 'Your documents will appear here once the Guild has added them.'}</p>
      )}
    </section>
  );
}
