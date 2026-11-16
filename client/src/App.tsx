import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import type { DashboardStats, Hazard, HazardCategory, Severity, SessionUser } from '../../shared/types';

type Navigate = (path: string) => void;

const severityColors: Record<Severity, string> = {
  LOW: '#4c9a72', MEDIUM: '#d39b3d', HIGH: '#d26b43', CRITICAL: '#bb3d43',
};
const categoryLabels: Record<HazardCategory, string> = {
  POTHOLE: 'Pothole', FLOODED_ROAD: 'Flooded road', OPEN_MANHOLE: 'Open manhole', DAMAGED_SIDEWALK: 'Damaged sidewalk', MISSING_SIGN: 'Missing sign', UNSAFE_CROSSING: 'Unsafe crossing',
};

function App({ path, navigate, session, onLogin, onLogout }: { path: string; navigate: Navigate; session: SessionUser | null; onLogin: (user: SessionUser, token: string) => void; onLogout: () => void }) {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetch('/api/hazards').then((response) => response.json()), fetch('/api/stats').then((response) => response.json())])
      .then(([nextHazards, nextStats]) => { setHazards(nextHazards); setStats(nextStats); })
      .finally(() => setLoading(false));
  }, []);

  const activePath = path === '/' ? 'overview' : path.slice(1);
  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate('/')} aria-label="Go to SiraSense overview">
          <span className="brand-mark">S</span><span><strong>SiraSense</strong><small>road intelligence</small></span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <NavButton active={activePath === 'overview'} onClick={() => navigate('/')}>Overview</NavButton>
          <NavButton active={activePath === 'hazards'} onClick={() => navigate('/hazards')}>Hazard map</NavButton>
          <NavButton active={activePath === 'report'} onClick={() => navigate('/report')}>Report a hazard</NavButton>
          <NavButton active={activePath === 'admin'} onClick={() => navigate('/admin')}>Admin review</NavButton>
        </nav>
        {session ? <button className="account-chip account-button" onClick={onLogout}><span className="status-dot" />{session.fullName} · sign out</button> : <button className="account-chip account-button" onClick={() => navigate('/login')}><span className="status-dot" />Sign in</button>}
      </header>

      <main className="page-wrap">
        {loading ? <LoadingState /> : (
          <>
            {activePath === 'login' && <AuthPage onLogin={onLogin} />}
            {activePath === 'report' && <ReportPage navigate={navigate} onCreated={(hazard) => setHazards((current) => [hazard, ...current])} />}
            {activePath === 'admin' && <AdminPage hazards={hazards} />}
            {(activePath === 'overview' || activePath === 'hazards') && <OverviewPage navigate={navigate} hazards={hazards} stats={stats!} mapOnly={activePath === 'hazards'} />}
          </>
        )}
      </main>
      <footer className="footer"><span>SiraSense prototype</span><span>Selected urban areas · Addis Ababa</span><span>Evidence before urgency</span></footer>
    </div>
  );
}

function NavButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return <button className={`nav-button ${active ? 'active' : ''}`} onClick={onClick}>{children}</button>;
}

function LoadingState() { return <div className="loading-state"><span className="loader" />Loading the Addis road picture…</div>; }

function OverviewPage({ navigate, hazards, stats, mapOnly }: { navigate: Navigate; hazards: Hazard[]; stats: DashboardStats; mapOnly: boolean }) {
  const [filter, setFilter] = useState('ALL');
  const visibleHazards = useMemo(() => filter === 'ALL' ? hazards : hazards.filter((hazard) => hazard.status === filter), [filter, hazards]);
  return (
    <>
      {!mapOnly && <section className="hero-row"><div><p className="eyebrow">CITIZEN SIGNAL LAYER / ADDIS ABABA</p><h1>See the road.<br /><em>Prioritize the risk.</em></h1><p className="hero-copy">SiraSense turns scattered road-hazard reports into one clear, location-aware picture for citizens and decision-makers.</p><button className="primary-button" onClick={() => navigate('/report')}>Report a hazard <span>↗</span></button></div><div className="hero-note"><span className="note-index">01</span><p>Every score has a reason.</p><small>Severity, urgency, community confirmation, and proximity work together instead of disappearing behind a colour.</small></div></section>}
      <section className={`workspace ${mapOnly ? 'workspace-wide' : ''}`}>
        <div className="map-column"><div className="section-heading"><div><p className="eyebrow">LIVE HAZARD MAP</p><h2>{mapOnly ? 'Explore active reports' : 'The city, in context'}</h2></div><span className="map-caption">{visibleHazards.length} signals in view</span></div><HazardMap hazards={visibleHazards} /></div>
        {!mapOnly && <aside className="signal-rail"><div className="rail-heading"><p className="eyebrow">OPERATIONS SNAPSHOT</p><span className="live-label"><i />live</span></div><div className="stats-grid"><StatCard value={stats.activeHazards} label="Active hazards" /><StatCard value={stats.awaitingReview} label="Awaiting review" tone="amber" /><StatCard value={stats.criticalHazards} label="Critical priority" tone="red" /><StatCard value={stats.resolvedThisMonth} label="Resolved this month" tone="green" /></div><div className="rail-divider" /><div className="rail-heading"><p className="eyebrow">PRIORITY QUEUE</p><button className="text-button" onClick={() => navigate('/admin')}>Open review ↗</button></div><div className="queue-list">{hazards.slice(0, 3).map((hazard, index) => <QueueItem key={hazard.id} hazard={hazard} index={index} />)}</div></aside>}
      </section>
      <section className="list-section"><div className="section-heading"><div><p className="eyebrow">RECENT SIGNALS</p><h2>What people are seeing</h2></div><div className="filter-group">{['ALL', 'PENDING', 'UNDER_REVIEW', 'VERIFIED'].map((value) => <button key={value} className={filter === value ? 'filter-active' : ''} onClick={() => setFilter(value)}>{value === 'ALL' ? 'All' : value.replace('_', ' ')}</button>)}</div></div><div className="hazard-list">{visibleHazards.map((hazard) => <HazardRow key={hazard.id} hazard={hazard} />)}</div></section>
    </>
  );
}

function HazardMap({ hazards }: { hazards: Hazard[] }) {
  const tileUrl = import.meta.env.VITE_MAP_TILE_URL as string | undefined;
  return <div className="map-frame"><MapContainer center={[9.0104, 38.7567]} zoom={13} scrollWheelZoom={false} className="map">{tileUrl ? <TileLayerFallback url={tileUrl} /> : <PreviewMapBackdrop />}{hazards.map((hazard) => <CircleMarker key={hazard.id} center={[hazard.latitude, hazard.longitude]} radius={10} pathOptions={{ color: severityColors[hazard.severity], fillColor: severityColors[hazard.severity], fillOpacity: 0.82, weight: 3 }}><Popup><strong>{hazard.title}</strong><br />{hazard.trackingNumber}<br />Priority {hazard.priorityScore}</Popup></CircleMarker>)}</MapContainer><div className="map-legend"><span><i className="legend-dot critical" />Critical</span><span><i className="legend-dot high" />High</span><span><i className="legend-dot medium" />Moderate</span></div><div className="map-stamp">WGS84 · SELECTED STUDY AREA</div></div>;
}

function TileLayerFallback({ url }: { url: string }) { return <TileLayer attribution='&copy; OpenStreetMap contributors' url={url} />; }

function PreviewMapBackdrop() {
  return <div className="map-backdrop" aria-label="Local preview map layer"><i className="road road-one" /><i className="road road-two" /><i className="road road-three" /><span className="map-label label-one">Bole Road</span><span className="map-label label-two">Mexico Square</span><span className="map-label label-three">University corridor</span><span className="preview-map-note">LOCAL PREVIEW LAYER · SET VITE_MAP_TILE_URL FOR OSM</span></div>;
}

function StatCard({ value, label, tone = '' }: { value: number; label: string; tone?: string }) { return <div className={`stat-card ${tone}`}><strong>{value}</strong><span>{label}</span></div>; }
function QueueItem({ hazard, index }: { hazard: Hazard; index: number }) { return <div className="queue-item"><span className="queue-number">0{index + 1}</span><div><strong>{hazard.title}</strong><small>{categoryLabels[hazard.category]} · {hazard.landmark}</small></div><span className="score-pill">{hazard.priorityScore}</span></div>; }
function HazardRow({ hazard }: { hazard: Hazard }) { return <article className="hazard-row"><div className="severity-bar" style={{ backgroundColor: severityColors[hazard.severity] }} /><div className="hazard-main"><div className="row-meta"><span>{hazard.trackingNumber}</span><span>·</span><span>{categoryLabels[hazard.category]}</span><StatusTag status={hazard.status} /></div><h3>{hazard.title}</h3><p>{hazard.description}</p><small>{hazard.subCity} · {hazard.landmark} · {hazard.reportCount} linked report{hazard.reportCount === 1 ? '' : 's'}</small></div><div className="row-score"><span>priority</span><strong>{hazard.priorityScore}</strong><small>/ 100</small></div></article>; }
function StatusTag({ status }: { status: Hazard['status'] }) { return <span className={`status-tag ${status.toLowerCase()}`}>{status.replace('_', ' ')}</span>; }

function ReportPage({ navigate, onCreated }: { navigate: Navigate; onCreated: (hazard: Hazard) => void }) {
  const [form, setForm] = useState({ category: 'POTHOLE', title: '', description: '', severity: 'MEDIUM', urgency: 50, latitude: 9.0104, longitude: 38.7567, subCity: 'Kirkos', landmark: '' });
  const [message, setMessage] = useState('');
  const update = (key: string, value: string | number) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setMessage('Submitting…'); const token = window.localStorage.getItem('sirasense.token'); const response = await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(form) }); const data = await response.json(); if (!response.ok) { setMessage(data.message ?? 'Please check the form.'); return; } onCreated(data.hazard); setMessage(`Report received as ${data.hazard.trackingNumber}. It is now pending review.`); };
  return <section className="form-shell"><div className="form-intro"><p className="eyebrow">NEW CITIZEN REPORT</p><h1>Put the hazard<br /><em>on the map.</em></h1><p>Share what you see. The first report starts the record; nearby reports can later strengthen the signal.</p><button className="back-link" onClick={() => navigate('/')}>← Back to overview</button></div><form className="report-form" onSubmit={submit}><div className="form-section"><p className="form-kicker">01 / IDENTIFY THE ISSUE</p><label>Hazard category<select value={form.category} onChange={(event) => update('category', event.target.value)}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Short title<input required minLength={5} value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="e.g. Deep pothole at the junction" /></label><label>What is happening?<textarea required minLength={15} value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Describe what a road user should know…" /></label></div><div className="form-section split-fields"><label>Severity<select value={form.severity} onChange={(event) => update('severity', event.target.value)}><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label><label>Urgency <span className="field-value">{form.urgency}/100</span><input type="range" min="0" max="100" value={form.urgency} onChange={(event) => update('urgency', Number(event.target.value))} /></label></div><div className="form-section"><p className="form-kicker">02 / PLACE THE SIGNAL</p><div className="coordinate-note"><span className="pin-glyph">⌖</span><div><strong>Map pin captured</strong><small>{form.latitude.toFixed(4)}° N · {form.longitude.toFixed(4)}° E</small></div><button type="button" className="small-button" onClick={() => setMessage('Map pin selection will be connected in the next slice.')}>Adjust</button></div><div className="split-fields"><label>Sub-city<input required value={form.subCity} onChange={(event) => update('subCity', event.target.value)} /></label><label>Landmark <span className="optional">optional</span><input value={form.landmark} onChange={(event) => update('landmark', event.target.value)} placeholder="Nearby landmark" /></label></div></div><button className="primary-button form-submit" type="submit">Submit for review <span>↗</span></button>{message && <p className="form-message">{message}</p>}</form></section>;
}

function AdminPage({ hazards }: { hazards: Hazard[] }) { return <section className="admin-shell"><div className="section-heading"><div><p className="eyebrow">ADMINISTRATOR WORKSPACE</p><h1>Review the signal queue</h1><p className="section-lead">A transparent queue for screening, verification, and prioritization decisions.</p></div><span className="live-label"><i />demo data</span></div><div className="admin-grid"><div className="review-list">{hazards.map((hazard) => <div className="review-card" key={hazard.id}><div className="review-card-top"><StatusTag status={hazard.status} /><span className="review-score">{hazard.priorityScore} priority</span></div><h3>{hazard.title}</h3><p>{hazard.description}</p><div className="review-factors"><span>Severity <b>{hazard.severity}</b></span><span>Urgency <b>{hazard.urgency}</b></span><span>Confirmations <b>{hazard.confirmations}</b></span><span>Proximity <b>{hazard.proximityScore}</b></span></div><div className="review-actions"><button className="small-button">Open case</button><button className="small-button quiet">Flag for screening</button></div></div>)}</div><aside className="method-card"><p className="eyebrow">HOW PRIORITY WORKS</p><h2>No black box.</h2><p>The score is a weighted decision aid, not a replacement for professional inspection.</p><div className="weight-row"><span>Severity</span><strong>35%</strong><i style={{ width: '35%' }} /></div><div className="weight-row"><span>Urgency</span><strong>20%</strong><i style={{ width: '20%' }} /></div><div className="weight-row"><span>Community</span><strong>25%</strong><i style={{ width: '25%' }} /></div><div className="weight-row"><span>Proximity</span><strong>20%</strong><i style={{ width: '20%' }} /></div><p className="method-footnote">Confirmations increase confidence, but administrators make the verification decision.</p></aside></div></section>; }

function AuthPage({ onLogin }: { onLogin: (user: SessionUser, token: string) => void }) {
  const [isRegistering, setIsRegistering] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: 'admin@sirasense.test', password: 'Demo123!' });
  const [message, setMessage] = useState('');
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setMessage('Checking your details…'); const path = isRegistering ? '/api/auth/register' : '/api/auth/login'; const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); const data = await response.json(); if (!response.ok) { setMessage(data.message ?? 'Could not complete that request.'); return; } if (isRegistering) { setMessage('Account created. Sign in with your new details.'); setIsRegistering(false); return; } onLogin(data.user, data.token); };
  return <section className="auth-shell"><div className="auth-copy"><p className="eyebrow">CITIZEN ACCESS</p><h1>{isRegistering ? 'Create a place to follow your signals.' : 'Return to the road picture.'}</h1><p>Accounts let citizens track reports, confirm existing hazards, and receive status updates without exposing their contact details on the public map.</p></div><form className="auth-card" onSubmit={submit}><div className="auth-card-heading"><span className="brand-mark">S</span><div><strong>{isRegistering ? 'Create account' : 'Sign in'}</strong><small>SiraSense access</small></div></div>{isRegistering && <label>Full name<input required minLength={2} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder="Your name" /></label>}<label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Password<input required type="password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label><button className="primary-button form-submit" type="submit">{isRegistering ? 'Create account' : 'Sign in'} <span>↗</span></button>{message && <p className="form-message">{message}</p>}<button className="text-button auth-toggle" type="button" onClick={() => { setIsRegistering(!isRegistering); setMessage(''); }}>{isRegistering ? 'Already have an account? Sign in' : 'Need an account? Register'}</button><p className="demo-hint">Demo administrator: admin@sirasense.test / Demo123!</p></form></section>;
}

export { App };
