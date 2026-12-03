import React, { useEffect, useState } from 'react';
import { AccreditationDashboardCard } from './AccreditationStatus.jsx';
import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { DEMO_RECORDS, DEMO_SERVICES } from './data/demo.js';
import { IconFor, ServiceArrow, Status } from './UiParts.jsx';
import IntegrationStatus from './components/IntegrationStatus.jsx';
import { DATA_MODE, INTEGRATIONS, portalApi } from './services/api.js';
import { RecordsSummary } from './LiveRecords.jsx';
import { Notice, PageHeading } from './UiParts.jsx';
import { liveServices } from './combinedFlow.js';
import { stageTiles } from './dashboardTiles.js';
const LIVE_SERVICES = [
  {
    kind: 'membership',
    title: 'Membership',
    description: 'Join the Guild or find out about membership options.',
    action: 'Go to membership',
    theme: 'pink',
  },
  {
    kind: 'accreditation',
    title: 'Accreditation',
    description: 'Apply for accreditation for your training centre.',
    action: 'Go to accreditation',
    theme: 'cream',
  },
  {
    kind: 'insurance',
    title: 'Insurance',
    description: 'Find cover designed around your business.',
    action: 'Go to insurance',
    theme: 'violet',
  },
];
// The Dashboard is for people who are signed in. Anyone else goes to the sign-in page, which also offers registration (Guild, 5 November 2026).
function useSignedInName() {
  const [state, setState] = useState({ status: 'checking', firstName: '' });
  useEffect(() => {
    let live = true;
    portalApi
      .getIdentity()
      .then(
        user =>
          live && setState(user ? { status: 'in', firstName: user.firstName || '' } : { status: 'out', firstName: '' }),
      )
      .catch(() => live && setState({ status: 'out', firstName: '' }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}
function LiveDashboard() {
  const who = useSignedInName();
  // undefined while the stage read is pending, so the old cards are not shown and then swapped; null when it failed.
  const [stageData, setStageData] = useState(undefined);
  const stagesOn = INTEGRATIONS.dashboardStages;
  useEffect(() => {
    if (who.status !== 'in' || !stagesOn) return undefined;
    let active = true;
    portalApi
      .getDashboard()
      .then(data => {
        if (active) setStageData(data || null);
      })
      .catch(() => {
        if (active) setStageData(null);
      });
    return () => {
      active = false;
    };
  }, [who.status, stagesOn]);
  if (who.status === 'checking' || (stagesOn && who.status === 'in' && stageData === undefined))
    return (
      <div className="page dashboard">
        <p role="status">
          {who.status === 'checking' ? 'Checking your signed-in session…' : 'Loading your dashboard…'}
        </p>
      </div>
    );
  if (who.status === 'out') return <Navigate to="/login" replace />;
  const tiles =
    stagesOn && stageData
      ? stageTiles(stageData.stage, stageData.subgroup, stageData.tileRecords, new Date(), stageData.country)
      : null;
  return (
    <div className="page dashboard">
      <PageHeading title={who.firstName ? 'Hi, ' + who.firstName : 'Hi'} />
      <div className="services-grid">
        {tiles
          ? tiles.map(s =>
              // The live accreditation card keeps showing an application in progress; the stage caption is its fallback text.
              // An amber or red renewal message takes its place.
              s.kind === 'accreditation' && INTEGRATIONS.crmRecords && s.tone === 'green' ? (
                <AccreditationDashboardCard key={s.kind} service={{ ...s, description: s.caption }} />
              ) : (
                <Link
                  key={s.kind}
                  className={
                    'service-card ' +
                    s.theme +
                    (s.tone === 'amber' ? ' renewal-amber' : s.tone === 'red' ? ' renewal-red' : '')
                  }
                  to={s.to}
                >
                  <span className="service-icon">
                    <IconFor kind={s.kind} />
                  </span>
                  <strong>{s.title}</strong>
                  <p>{s.caption}</p>
                  <ServiceArrow>{s.action}</ServiceArrow>
                </Link>
              ),
            )
          : liveServices(LIVE_SERVICES, INTEGRATIONS.combinedFlow).map(s =>
              s.kind === 'accreditation' && INTEGRATIONS.crmRecords ? (
                <AccreditationDashboardCard key={s.kind} service={s} />
              ) : (
                <Link key={s.kind} className={'service-card ' + s.theme} to={'/' + s.kind}>
                  <span className="service-icon">
                    <IconFor kind={s.kind} />
                  </span>
                  <strong>{s.title}</strong>
                  <p>{s.description}</p>
                  <ServiceArrow>{s.action}</ServiceArrow>
                </Link>
              ),
            )}
      </div>
      {INTEGRATIONS.crmRecords && <RecordsSummary />}
    </div>
  );
}
export default function Dashboard() {
  if (DATA_MODE === 'api') return <LiveDashboard />;
  return (
    <div className="page dashboard">
      <div className="eyebrow welcome">
        WELCOME TO YOUR PORTAL <span>October 2026 · Example date</span>
      </div>
      <div className="hero">
        <div className="hero-copy">
          <div className="hero-top">
            <Sparkles size={16} /> Your Guild journey
          </div>
          <h1>
            Everything you need,
            <br />
            <em>beautifully together.</em>
          </h1>
          <p>Explore membership, insurance and training centre accreditation in one place.</p>
          <div className="hero-buttons">
            <Link className="btn btn-dark" to="/accreditation/new">
              Start an application <ArrowRight size={17} />
            </Link>
            <Link className="btn btn-on-pink" to="/records">
              View sample records <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>
        <div className="hero-visual" aria-hidden>
          <div className="hero-orbit orbit1" />
          <div className="hero-orbit orbit2" />
          <div className="hero-circle">
            <span>beauty</span>
            <strong>guild</strong>
          </div>
          <span className="spark one">✧</span>
        </div>
      </div>
      <div className="demo-strip">
        <div>
          <strong>Explore the V2 preview</strong>
          <span>Demonstration only. Your CRM records and account are not connected.</span>
        </div>
        <span>NO LIVE DATA</span>
      </div>
      <div className="stat-row">
        <div className="stat">
          <span>Sample applications</span>
          <strong>04</strong>
          <small>Demonstration records</small>
        </div>
        <div className="stat">
          <span>Under review</span>
          <strong>01</strong>
          <small>Example status only</small>
        </div>
        <div className="stat">
          <span>Live API integrations</span>
          <strong>00</strong>
          <small>Connections to follow</small>
        </div>
      </div>
      <div className="section-row">
        <div>
          <small className="eyebrow">YOUR GUILD SERVICES</small>
          <h2>What would you like to do?</h2>
        </div>
        <span>Choose a service to explore</span>
      </div>
      <div className="services-grid">
        {DEMO_SERVICES.map(s => (
          <Link key={s.kind} className={'service-card ' + s.theme} to={'/' + s.kind}>
            <span className="service-icon">
              <IconFor kind={s.kind} />
            </span>
            <small>GUILD SERVICES</small>
            <strong>{s.title}</strong>
            <p>{s.description}</p>
            <ServiceArrow>{s.action}</ServiceArrow>
          </Link>
        ))}
      </div>
      <div className="section-row section-row-lower">
        <div>
          <small className="eyebrow">AT A GLANCE</small>
          <h2>Recent sample activity</h2>
        </div>
        <Link className="text-link" to="/records">
          All records <ArrowRight size={16} />
        </Link>
      </div>
      <div className="surface">
        <div className="table-scroll">
          <table className="record-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Application</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {DEMO_RECORDS.slice(0, 3).map(r => (
                <tr key={r.id}>
                  <td>
                    <Link className="reference" to={'/records/' + r.kind + '/' + r.id + '?tab=overview'}>
                      {r.reference}
                    </Link>
                    <small>{r.category}</small>
                  </td>
                  <td>
                    <strong>{r.title}</strong>
                    <small>{r.subtitle}</small>
                  </td>
                  <td>
                    <Status value={r.status} />
                  </td>
                  <td className="muted">{r.updated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <IntegrationStatus />
    </div>
  );
}
