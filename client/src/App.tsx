import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import type { DashboardStats, Hazard, HazardCategory, HazardStatus, Severity, SessionUser } from '../../shared/types';

type Navigate = (path: string) => void;
type ApiError = { message?: string };
type DuplicateCandidate = { hazard: Hazard; distanceMeters: number };

type ReportForm = {
  category: HazardCategory;
  title: string;
  description: string;
  severity: Severity;
  urgency: number;
  latitude: number;
  longitude: number;
  subCity: string;
  landmark: string;
};

const severityColors: Record<Severity, string> = {
  LOW: '#4c9a72', MEDIUM: '#d39b3d', HIGH: '#d26b43', CRITICAL: '#bb3d43',
};

const categoryLabels: Record<HazardCategory, string> = {
  POTHOLE: 'Pothole', FLOODED_ROAD: 'Flooded road', OPEN_MANHOLE: 'Open manhole',
  DAMAGED_SIDEWALK: 'Damaged sidewalk', MISSING_SIGN: 'Missing sign', UNSAFE_CROSSING: 'Unsafe crossing',
};

const statusLabels: Record<HazardStatus, string> = {
  PENDING: 'Pending', UNDER_REVIEW: 'Under review', VERIFIED: 'Verified',
  IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', REJECTED: 'Rejected',
};

const allStatuses: HazardStatus[] = ['PENDING', 'UNDER_REVIEW', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'];
const allSeverities: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as ApiError).message ?? 'The request could not be completed.');
  return data as T;
}

function authHeaders(): HeadersInit {
  const token = window.localStorage.getItem('sirasense.token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function App({ path, navigate, session, onLogin, onLogout }: {
  path: string;
  navigate: Navigate;
  session: SessionUser | null;
  onLogin: (user: SessionUser, token: string) => void;
  onLogout: () => void;
}) {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    Promise.all([api<Hazard[]>('/api/hazards'), api<DashboardStats>('/api/stats')])
      .then(([nextHazards, nextStats]) => { setHazards(nextHazards); setStats(nextStats); })
      .catch((error: Error) => setLoadError(error.message))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const detailMatch = path.match(/^\/hazards\/([^/]+)$/);
  const activePath = path === '/' ? 'overview' : path.split('/')[1] || 'overview';

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate('/')} aria-label="Go to SiraSense overview">
          <span className="brand-mark">S</span>
          <span><strong>SiraSense</strong><small>road intelligence</small></span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <NavButton active={activePath === 'overview'} onClick={() => navigate('/')}>Overview</NavButton>
          <NavButton active={activePath === 'hazards'} onClick={() => navigate('/hazards')}>Hazard map</NavButton>
          <NavButton active={activePath === 'report'} onClick={() => navigate('/report')}>Report a hazard</NavButton>
          {session && <NavButton active={activePath === 'my-reports'} onClick={() => navigate('/my-reports')}>My reports</NavButton>}
          {session && session.role !== 'CITIZEN' && <NavButton active={activePath === 'admin'} onClick={() => navigate('/admin')}>Admin review</NavButton>}
        </nav>
        {session ? (
          <button className="account-chip account-button" onClick={onLogout} title="Sign out">
            <span className="status-dot" />{session.fullName} <span className="account-action">· sign out</span>
          </button>
        ) : (
          <button className="account-chip account-button" onClick={() => navigate('/login')}><span className="status-dot" />Sign in</button>
        )}
      </header>

      <main className="page-wrap">
        {loading ? <LoadingState /> : loadError ? <ErrorState message={loadError} onRetry={refresh} /> : (
          <>
            {activePath === 'login' && <AuthPage onLogin={onLogin} />}
            {activePath === 'report' && <ReportPage navigate={navigate} onCreated={(hazard) => { setHazards((current) => [hazard, ...current]); refresh(); }} />}
            {activePath === 'my-reports' && <MyReportsPage navigate={navigate} session={session} />}
            {activePath === 'admin' && <AdminPage navigate={navigate} hazards={hazards} session={session} onRefresh={refresh} />}
            {detailMatch && <HazardDetailPage hazardId={detailMatch[1]} navigate={navigate} session={session} onRefresh={refresh} />}
            {!detailMatch && (activePath === 'overview' || activePath === 'hazards') && <OverviewPage navigate={navigate} hazards={hazards} stats={stats!} mapOnly={activePath === 'hazards'} />}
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
function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) { return <div className="state-card"><p className="eyebrow">CONNECTION CHECK</p><h2>The road picture is temporarily unavailable.</h2><p>{message}</p><button className="primary-button" onClick={onRetry}>Try again <span>↗</span></button></div>; }

function OverviewPage({ navigate, hazards, stats, mapOnly }: { navigate: Navigate; hazards: Hazard[]; stats: DashboardStats; mapOnly: boolean }) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HazardStatus | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<HazardCategory | 'ALL'>('ALL');
  const visibleHazards = useMemo(() => hazards.filter((hazard) => {
    const matchesQuery = !query || `${hazard.title} ${hazard.landmark} ${hazard.trackingNumber}`.toLowerCase().includes(query.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || hazard.status === statusFilter;
    const matchesCategory = categoryFilter === 'ALL' || hazard.category === categoryFilter;
    return matchesQuery && matchesStatus && matchesCategory;
  }), [categoryFilter, hazards, query, statusFilter]);

  return (
    <>
      {!mapOnly && <><section className="hero-row"><div><p className="eyebrow">CITIZEN SIGNAL LAYER / ADDIS ABABA</p><h1>See the road.<br /><em>Prioritize the risk.</em></h1><p className="hero-copy">SiraSense turns scattered road-hazard reports into one clear, location-aware picture for citizens and decision-makers.</p><button className="primary-button" onClick={() => navigate('/report')}>Report a hazard <span>↗</span></button></div><div className="hero-note"><span className="note-index">01</span><p>Every score has a reason.</p><small>Severity, urgency, community confirmation, and proximity work together instead of disappearing behind a colour.</small></div></section><section className="workflow-strip" aria-label="How SiraSense works"><div className="workflow-intro"><p className="eyebrow">THE SIGNAL LOOP</p><h2>From a road sighting to a review-ready case.</h2></div><WorkflowStep number="01" title="Report" copy="A citizen captures the issue, location, severity, and urgency." /><WorkflowStep number="02" title="Group" copy="Nearby same-category signals are surfaced before duplicates spread." /><WorkflowStep number="03" title="Prioritize" copy="A transparent score helps the review team act on the clearest risks." /></section></>}
      <section className={`workspace ${mapOnly ? 'workspace-wide' : ''}`}>
        <div className="map-column"><div className="section-heading"><div><p className="eyebrow">LIVE HAZARD MAP</p><h2>{mapOnly ? 'Explore active reports' : 'The city, in context'}</h2></div><span className="map-caption">{visibleHazards.length} signals in view</span></div><HazardMap hazards={visibleHazards} onSelect={(id) => navigate(`/hazards/${id}`)} /></div>
        {!mapOnly && <aside className="signal-rail"><div className="rail-heading"><p className="eyebrow">OPERATIONS SNAPSHOT</p><span className="live-label"><i />live</span></div><div className="stats-grid"><StatCard value={stats.activeHazards} label="Active hazards" /><StatCard value={stats.awaitingReview} label="Awaiting review" tone="amber" /><StatCard value={stats.criticalHazards} label="Critical priority" tone="red" /><StatCard value={stats.resolvedThisMonth} label="Resolved this month" tone="green" /></div><div className="rail-divider" /><div className="rail-heading"><p className="eyebrow">PRIORITY QUEUE</p><button className="text-button" onClick={() => navigate('/admin')}>Open review ↗</button></div><div className="queue-list">{hazards.slice(0, 3).map((hazard, index) => <QueueItem key={hazard.id} hazard={hazard} index={index} onClick={() => navigate(`/hazards/${hazard.id}`)} />)}</div></aside>}
      </section>
      <section className="list-section"><div className="section-heading"><div><p className="eyebrow">RECENT SIGNALS</p><h2>What people are seeing</h2></div></div><div className="filter-bar"><label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title, landmark, or tracking number" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as HazardStatus | 'ALL')}><option value="ALL">All statuses</option>{allStatuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as HazardCategory | 'ALL')}><option value="ALL">All categories</option>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div className="hazard-list">{visibleHazards.length ? visibleHazards.map((hazard) => <HazardRow key={hazard.id} hazard={hazard} onClick={() => navigate(`/hazards/${hazard.id}`)} />) : <div className="empty-state">No signals match those filters.</div>}</div></section>
    </>
  );
}

function HazardMap({ hazards, onSelect, picker = false, pin, onPin }: { hazards: Hazard[]; onSelect?: (id: string) => void; picker?: boolean; pin?: { latitude: number; longitude: number }; onPin?: (latitude: number, longitude: number) => void }) {
  const tileUrl = import.meta.env.VITE_MAP_TILE_URL as string | undefined;
  return <div className={`map-frame ${picker ? 'map-picker-frame' : ''}`}><MapContainer center={[9.0104, 38.7567]} zoom={13} scrollWheelZoom={!picker} className="map">{tileUrl ? <TileLayer attribution="&copy; OpenStreetMap contributors" url={tileUrl} /> : <PreviewMapBackdrop />}{picker && onPin && <MapClickHandler onPick={onPin} />}{hazards.map((hazard) => <CircleMarker key={hazard.id} center={[hazard.latitude, hazard.longitude]} radius={picker ? 7 : 10} pathOptions={{ color: severityColors[hazard.severity], fillColor: severityColors[hazard.severity], fillOpacity: 0.82, weight: 3 }} eventHandlers={onSelect ? { click: () => onSelect(hazard.id) } : undefined}><Popup><strong>{hazard.title}</strong><br />{hazard.trackingNumber}<br />Priority {hazard.priorityScore}{onSelect && <><br /><button className="popup-link" onClick={() => onSelect(hazard.id)}>Open hazard ↗</button></>}</Popup></CircleMarker>)}{picker && pin && <CircleMarker center={[pin.latitude, pin.longitude]} radius={11} pathOptions={{ color: '#172026', fillColor: '#e3a72f', fillOpacity: 1, weight: 3 }} />}</MapContainer>{!picker && <><div className="map-legend"><span><i className="legend-dot critical" />Critical</span><span><i className="legend-dot high" />High</span><span><i className="legend-dot medium" />Moderate</span></div><div className="map-stamp">WGS84 · SELECTED STUDY AREA</div></>}{picker && <div className="picker-hint">Click the map to place the report pin</div>}</div>;
}

function MapClickHandler({ onPick }: { onPick: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: (event) => onPick(event.latlng.lat, event.latlng.lng) });
  return null;
}

function PreviewMapBackdrop() { return <div className="map-backdrop" aria-label="Local preview map layer"><i className="road road-one" /><i className="road road-two" /><i className="road road-three" /><span className="map-label label-one">Bole Road</span><span className="map-label label-two">Mexico Square</span><span className="map-label label-three">University corridor</span><span className="preview-map-note">LOCAL PREVIEW LAYER · SET VITE_MAP_TILE_URL FOR OSM</span></div>; }
function StatCard({ value, label, tone = '' }: { value: number; label: string; tone?: string }) { return <div className={`stat-card ${tone}`}><strong>{value}</strong><span>{label}</span></div>; }
function WorkflowStep({ number, title, copy }: { number: string; title: string; copy: string }) { return <div className="workflow-step"><span>{number}</span><div><strong>{title}</strong><p>{copy}</p></div></div>; }
function QueueItem({ hazard, index, onClick }: { hazard: Hazard; index: number; onClick: () => void }) { return <button className="queue-item" onClick={onClick}><span className="queue-number">0{index + 1}</span><span><strong>{hazard.title}</strong><small>{categoryLabels[hazard.category]} · {hazard.landmark}</small></span><span className="score-pill">{hazard.priorityScore}</span></button>; }
function HazardRow({ hazard, onClick }: { hazard: Hazard; onClick: () => void }) { return <button className="hazard-row" onClick={onClick}><span className="severity-bar" style={{ backgroundColor: severityColors[hazard.severity] }} /><span className="hazard-main"><span className="row-meta"><span>{hazard.trackingNumber}</span><span>·</span><span>{categoryLabels[hazard.category]}</span><StatusTag status={hazard.status} /></span><strong>{hazard.title}</strong><span className="hazard-description">{hazard.description}</span><small>{hazard.subCity} · {hazard.landmark} · {hazard.reportCount} linked report{hazard.reportCount === 1 ? '' : 's'}</small></span><span className="row-score"><span>priority</span><strong>{hazard.priorityScore}</strong><small>/ 100</small></span></button>; }
function StatusTag({ status }: { status: HazardStatus }) { return <span className={`status-tag ${status.toLowerCase()}`}>{statusLabels[status]}</span>; }

function ReportPage({ navigate, onCreated }: { navigate: Navigate; onCreated: (hazard: Hazard) => void }) {
  const initialPin = { latitude: 9.0104, longitude: 38.7567 };
  const [form, setForm] = useState<ReportForm>({ category: 'POTHOLE', title: '', description: '', severity: 'MEDIUM', urgency: 50, ...initialPin, subCity: 'Kirkos', landmark: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const update = <K extends keyof ReportForm>(key: K, value: ReportForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const useCurrentLocation = () => {
    if (!navigator.geolocation) { setError('This browser does not expose location services. Place the pin manually.'); return; }
    setMessage('Requesting your location…');
    navigator.geolocation.getCurrentPosition((position) => { update('latitude', position.coords.latitude); update('longitude', position.coords.longitude); setMessage('Location captured. Check the pin before submitting.'); }, () => setError('Location access was not available. Place the pin manually.'));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setMessage('Submitting…'); setError('');
    try { const data = await api<{ hazard: Hazard }>('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(form) }); onCreated(data.hazard); setMessage(`Report received as ${data.hazard.trackingNumber}. It is now pending review.`); setForm((current) => ({ ...current, title: '', description: '', landmark: '' })); }
    catch (requestError) { setMessage(''); setError(requestError instanceof Error ? requestError.message : 'Please check the form.'); }
  };
  return <section className="form-shell"><div className="form-intro"><p className="eyebrow">NEW CITIZEN REPORT</p><h1>Put the hazard<br /><em>on the map.</em></h1><p>Share what you see. The first report starts the record; nearby reports can later strengthen the signal.</p><button className="back-link" onClick={() => navigate('/')}>← Back to overview</button></div><form className="report-form" onSubmit={submit}><div className="form-section"><p className="form-kicker">01 / IDENTIFY THE ISSUE</p><label>Hazard category<select value={form.category} onChange={(event) => update('category', event.target.value as HazardCategory)}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Short title<input required minLength={5} value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="e.g. Deep pothole at the junction" /></label><label>What is happening?<textarea required minLength={15} value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Describe what a road user should know…" /></label></div><div className="form-section split-fields"><label>Severity<select value={form.severity} onChange={(event) => update('severity', event.target.value as Severity)}>{allSeverities.map((severity) => <option key={severity}>{severity}</option>)}</select></label><label>Urgency <span className="field-value">{form.urgency}/100</span><input type="range" min="0" max="100" value={form.urgency} onChange={(event) => update('urgency', Number(event.target.value))} /></label></div><div className="form-section"><p className="form-kicker">02 / PLACE THE SIGNAL</p><HazardMap hazards={[]} picker pin={form} onPin={(latitude, longitude) => { update('latitude', Number(latitude.toFixed(6))); update('longitude', Number(longitude.toFixed(6))); setMessage('Map pin updated.'); }} /><div className="coordinate-note"><span className="pin-glyph">⌖</span><span><strong>Map pin captured</strong><small>{form.latitude.toFixed(4)}° N · {form.longitude.toFixed(4)}° E</small></span><button type="button" className="small-button" onClick={useCurrentLocation}>Use my location</button></div><div className="split-fields"><label>Sub-city<input required value={form.subCity} onChange={(event) => update('subCity', event.target.value)} /></label><label>Landmark <span className="optional">optional</span><input value={form.landmark} onChange={(event) => update('landmark', event.target.value)} placeholder="Nearby landmark" /></label></div></div><button className="primary-button form-submit" type="submit">Submit for review <span>↗</span></button>{error && <p className="form-error">{error}</p>}{message && <p className="form-message">{message}</p>}</form></section>;
}

function HazardDetailPage({ hazardId, navigate, session, onRefresh }: { hazardId: string; navigate: Navigate; session: SessionUser | null; onRefresh: () => void }) {
  const [hazard, setHazard] = useState<Hazard | null>(null);
  const [candidates, setCandidates] = useState<DuplicateCandidate[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { setHazard(null); Promise.all([api<Hazard>(`/api/hazards/${hazardId}`), api<{ candidates: DuplicateCandidate[] }>(`/api/hazards/${hazardId}/duplicate-candidates`)]).then(([nextHazard, nextCandidates]) => { setHazard(nextHazard); setCandidates(nextCandidates.candidates); }).catch((requestError: Error) => setError(requestError.message)); }, [hazardId]);
  const confirmHazard = async () => { if (!session) { navigate('/login'); return; } setMessage(''); try { const data = await api<{ hazard: Hazard }>(`/api/hazards/${hazardId}/confirm`, { method: 'POST', headers: authHeaders() }); setHazard(data.hazard); setMessage('Your confirmation was recorded.'); onRefresh(); } catch (requestError) { setMessage(requestError instanceof Error ? requestError.message : 'Could not record confirmation.'); } };
  if (error) return <div className="state-card"><p className="eyebrow">HAZARD LOOKUP</p><h2>That signal could not be found.</h2><p>{error}</p><button className="back-link" onClick={() => navigate('/hazards')}>← Return to map</button></div>;
  if (!hazard) return <LoadingState />;
  return <section className="detail-shell"><button className="back-link" onClick={() => navigate('/hazards')}>← Back to hazard map</button><div className="detail-header"><div><p className="eyebrow">{hazard.trackingNumber} · {categoryLabels[hazard.category]}</p><h1>{hazard.title}</h1><p className="detail-location">{hazard.subCity} · {hazard.landmark}</p></div><StatusTag status={hazard.status} /></div><div className="detail-grid"><div><div className="detail-card detail-description"><p className="eyebrow">FIELD NOTE</p><p>{hazard.description}</p><div className="detail-actions"><button className="primary-button" onClick={confirmHazard}>I have seen this too <span>↗</span></button><span className="confirmation-copy">{hazard.confirmations} community confirmation{hazard.confirmations === 1 ? '' : 's'}</span></div>{message && <p className="form-message">{message}</p>}</div><div className="detail-card"><div className="card-heading"><div><p className="eyebrow">NEARBY SIGNALS</p><h2>Possible duplicates</h2></div><span className="muted-mono">500 m scan</span></div>{candidates.length ? candidates.map((candidate) => <button className="candidate-row" key={candidate.hazard.id} onClick={() => navigate(`/hazards/${candidate.hazard.id}`)}><span><strong>{candidate.hazard.title}</strong><small>{candidate.hazard.trackingNumber} · {candidate.distanceMeters} m away</small></span><span>↗</span></button>) : <p className="muted-copy">No same-category signals were found within the development review radius.</p>}</div></div><PriorityCard hazard={hazard} /></div></section>;
}

function PriorityCard({ hazard }: { hazard: Hazard }) { return <aside className="priority-card"><p className="eyebrow">EXPLAINABLE PRIORITY</p><div className="priority-score"><strong>{hazard.priorityScore}</strong><span>/ 100</span></div><p className="muted-copy">This score is a decision aid. It does not replace professional road inspection.</p><ScoreBar label="Severity" value={severityValues[hazard.severity]} weight="35%" color={severityColors[hazard.severity]} /><ScoreBar label="Urgency" value={hazard.urgency} weight="20%" color="#e3a72f" /><ScoreBar label="Community" value={normalizeConfirmationsForDisplay(hazard.confirmations)} weight="25%" color="#7ca98d" /><ScoreBar label="Proximity" value={hazard.proximityScore} weight="20%" color="#8e9da7" /><div className="priority-formula">P = (S × 0.35) + (U × 0.20)<br />+ (Cₙ × 0.25) + (Lₚ × 0.20)</div></aside>; }
function ScoreBar({ label, value, weight, color }: { label: string; value: number; weight: string; color: string }) { return <div className="score-bar"><div><span>{label}</span><strong>{weight}</strong></div><i><b style={{ width: `${value}%`, backgroundColor: color }} /></i><small>{Math.round(value)}/100</small></div>; }
function normalizeConfirmationsForDisplay(confirmations: number) { return Math.min(100, Math.round(50 + (50 * Math.log1p(Math.min(Math.max(confirmations, 0), 50))) / Math.log1p(50))); }
const severityValues: Record<Severity, number> = { LOW: 25, MEDIUM: 50, HIGH: 75, CRITICAL: 100 };

function MyReportsPage({ navigate, session }: { navigate: Navigate; session: SessionUser | null }) {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { if (!session) return; api<Hazard[]>('/api/reports/mine', { headers: authHeaders() }).then(setHazards).catch((requestError: Error) => setError(requestError.message)); }, [session]);
  if (!session) return <section className="state-card"><p className="eyebrow">CITIZEN ACCESS</p><h2>Sign in to follow your reports.</h2><p>Tracking is attached to your SiraSense account so your contact details stay off the public map.</p><button className="primary-button" onClick={() => navigate('/login')}>Sign in <span>↗</span></button></section>;
  return <section className="reports-shell"><div className="section-heading"><div><p className="eyebrow">CITIZEN FOLLOW-UP</p><h1>Your reports</h1><p className="section-lead">Keep the tracking number for your records. Status changes will appear here as the review workflow progresses.</p></div></div>{error ? <div className="empty-state">{error}</div> : hazards.length ? <div className="hazard-list">{hazards.map((hazard) => <HazardRow key={hazard.id} hazard={hazard} onClick={() => navigate(`/hazards/${hazard.id}`)} />)}</div> : <div className="empty-state">You have not submitted a report in this development workspace yet.</div>}</section>;
}

function AdminPage({ navigate, hazards, session, onRefresh }: { navigate: Navigate; hazards: Hazard[]; session: SessionUser | null; onRefresh: () => void }) {
  if (!session || session.role === 'CITIZEN') return <section className="state-card"><p className="eyebrow">ADMINISTRATOR WORKSPACE</p><h2>This view is for the review team.</h2><p>Sign in with an administrator account to open screening and status controls.</p><button className="primary-button" onClick={() => navigate('/login')}>Sign in <span>↗</span></button></section>;
  return <section className="admin-shell"><div className="section-heading"><div><p className="eyebrow">ADMINISTRATOR WORKSPACE</p><h1>Review the signal queue</h1><p className="section-lead">Screen reports, inspect the score factors, and record a clear reason for every status change.</p></div><span className="live-label"><i />development data</span></div><div className="admin-grid"><div className="review-list">{hazards.map((hazard) => <ReviewCard key={hazard.id} hazard={hazard} navigate={navigate} onRefresh={onRefresh} />)}</div><aside className="method-card"><p className="eyebrow">HOW PRIORITY WORKS</p><h2>No black box.</h2><p>The score is a weighted decision aid, not a replacement for professional inspection.</p><div className="weight-row"><span>Severity</span><strong>35%</strong><i style={{ width: '35%' }} /></div><div className="weight-row"><span>Urgency</span><strong>20%</strong><i style={{ width: '20%' }} /></div><div className="weight-row"><span>Community</span><strong>25%</strong><i style={{ width: '25%' }} /></div><div className="weight-row"><span>Proximity</span><strong>20%</strong><i style={{ width: '20%' }} /></div><p className="method-footnote">Confirmations increase confidence, but administrators make the verification decision.</p></aside></div></section>;
}

function ReviewCard({ hazard, navigate, onRefresh }: { hazard: Hazard; navigate: Navigate; onRefresh: () => void }) {
  const [nextStatus, setNextStatus] = useState<HazardStatus>(hazard.status);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const updateStatus = async () => { setBusy(true); setMessage(''); try { const data = await api<{ message: string }>(`/api/hazards/${hazard.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ status: nextStatus, reason }) }); setMessage(data.message); onRefresh(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update status.'); } finally { setBusy(false); } };
  return <article className="review-card"><div className="review-card-top"><StatusTag status={hazard.status} /><span className="review-score">{hazard.priorityScore} priority</span></div><button className="review-title" onClick={() => navigate(`/hazards/${hazard.id}`)}>{hazard.title} <span>↗</span></button><p>{hazard.description}</p><div className="review-factors"><span>Severity <b>{hazard.severity}</b></span><span>Urgency <b>{hazard.urgency}</b></span><span>Confirmations <b>{hazard.confirmations}</b></span><span>Proximity <b>{hazard.proximityScore}</b></span></div><div className="review-controls"><label>Set status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value as HazardStatus)}>{allStatuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label><label>Reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Short review note" /></label><button className="small-button" disabled={busy || reason.trim().length < 3} onClick={updateStatus}>{busy ? 'Saving…' : 'Save status'}</button></div>{message && <p className="form-message">{message}</p>}</article>;
}

function AuthPage({ onLogin }: { onLogin: (user: SessionUser, token: string) => void }) {
  const [isRegistering, setIsRegistering] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: 'admin@sirasense.test', password: 'Demo123!' });
  const [message, setMessage] = useState('');
  const submit = async (event: FormEvent) => { event.preventDefault(); setMessage('Checking your details…'); const path = isRegistering ? '/api/auth/register' : '/api/auth/login'; try { const data = await api<{ user?: SessionUser; token?: string }>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); if (isRegistering) { setMessage('Account created. Sign in with your new details.'); setIsRegistering(false); return; } if (data.user && data.token) onLogin(data.user, data.token); } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not complete that request.'); } };
  return <section className="auth-shell"><div className="auth-copy"><p className="eyebrow">CITIZEN ACCESS</p><h1>{isRegistering ? 'Create a place to follow your signals.' : 'Return to the road picture.'}</h1><p>Accounts let citizens track reports, confirm existing hazards, and receive status updates without exposing their contact details on the public map.</p></div><form className="auth-card" onSubmit={submit}><div className="auth-card-heading"><span className="brand-mark">S</span><div><strong>{isRegistering ? 'Create account' : 'Sign in'}</strong><small>SiraSense access</small></div></div>{isRegistering && <label>Full name<input required minLength={2} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder="Your name" /></label>}<label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Password<input required type="password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label><button className="primary-button form-submit" type="submit">{isRegistering ? 'Create account' : 'Sign in'} <span>↗</span></button>{message && <p className="form-message">{message}</p>}<button className="text-button auth-toggle" type="button" onClick={() => { setIsRegistering(!isRegistering); setMessage(''); }}>{isRegistering ? 'Already have an account? Sign in' : 'Need an account? Register'}</button><p className="demo-hint">Demo administrator: admin@sirasense.test / Demo123!</p></form></section>;
}

export { App };
