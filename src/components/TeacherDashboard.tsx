import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, ChevronDown, CircleAlert, Cpu, GraduationCap, Layers3, ListFilter, LogOut, Search, ShieldCheck, Target, Users } from 'lucide-react';
import { models } from '../ai/modelCatalog';
import { demoClasses, demoNames, seedAttempts } from '../data/seedAttempts';
import { aggregateAttempts, percentage, type StudentTrouble } from '../services/aggregator';
import { fetchAttempts, logout } from '../services/firebase';
import { errorLabels, type AttemptRecord, type ModelId, type Profile } from '../types/steptrace';
import { AccountForm } from './AccountForm';
import { Button } from './ui/button';

type Sort = 'errors' | 'attempts' | 'name' | 'recent';
const sorters: Record<Sort, (a: StudentTrouble, b: StudentTrouble) => number> = {
  errors: (a, b) => b.errors - a.errors,
  attempts: (a, b) => b.attempts - a.attempts,
  name: (a, b) => a.name.localeCompare(b.name),
  recent: (a, b) => b.latest - a.latest,
};

function dateLabel(epoch: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(epoch);
}

export function TeacherDashboard({ view, profile }: { view: 'teacher' | 'admin'; profile: Profile | null }) {
  const [demo, setDemo] = useState(false);
  const [records, setRecords] = useState<AttemptRecord[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('errors');
  const allowed = view === 'admin' ? profile?.role === 'admin' : profile?.role === 'teacher' || profile?.role === 'admin';

  useEffect(() => {
    let active = true;
    setRecords([]);
    setError('');
    setSelectedClass('');
    if (demo || !allowed || !profile) { setPending(false); return; }
    setPending(true);
    void fetchAttempts(profile).then(data => {
      if (active) setRecords(data);
    }).catch(() => {
      if (active) setError('Could not load class records. Check your connection and account permissions.');
    }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [profile, allowed, demo, refresh]);

  const source = demo ? seedAttempts : records;
  const classIds = useMemo(() => [...new Set(source.map(record => record.classId))].sort(), [source]);
  const filtered = useMemo(() => selectedClass ? source.filter(record => record.classId === selectedClass) : source, [source, selectedClass]);
  const summary = useMemo(() => aggregateAttempts(filtered, demo ? demoNames : undefined), [filtered, demo]);
  const major = summary.weaknesses[0];
  const visible = summary.students.filter(student =>
    [student.name, ...student.classes, ...student.trouble.map(item => errorLabels[item.type])]
      .some(value => value.toLowerCase().includes(search.trim().toLowerCase())),
  ).sort((a, b) => sorters[sort](a, b) || a.name.localeCompare(b.name));
  const AccessIcon = view === 'admin' ? ShieldCheck : GraduationCap;
  const classLabel = (id: string) => demo ? demoClasses[id] ?? id : id;

  return <main id="main" className="workspace reports">
    <section className="workspace-intro report-intro">
      <div><div className="workspace-kicker"><AccessIcon size={17} /> {view === 'admin' ? 'ADMIN' : 'TEACHER'} WORKSPACE</div>
        <h1>{view === 'admin' ? 'Organization audit' : 'Classroom insights'}<span>.</span></h1>
        <p>{view === 'admin' ? 'Review cross-class patterns, model variants, and device runtime health.' : 'See where students get stuck and which skill the class should revisit.'}</p>
      </div>
      {(demo || allowed) && <div className="report-actions">
        {demo ? <><span className="count-chip">Demo data</span><Button onClick={() => { setDemo(false); setSelectedClass(''); }}>Exit demo</Button></>
          : <><Button onClick={() => setRefresh(value => value + 1)} disabled={pending}>Refresh records</Button>
            <Button onClick={() => { setRecords([]); void logout(); }}><LogOut size={16} /> Sign out</Button></>}
      </div>}
    </section>
    {!demo && !allowed ? <div className="access-grid">
      <section className="panel access-panel"><div className="panel-heading"><span className="heading-icon"><AccessIcon size={19} /></span>
        <div><h2>{view === 'admin' ? 'Administrator' : 'Teacher'} sign-in</h2><p>Use the account assigned by your school.</p></div></div>
        {profile ? <><p className="notice" role="status">The signed-in account does not have access to this workspace.</p>
          <Button onClick={() => void logout()}><LogOut size={16} /> Sign out</Button></> : <AccountForm />}
      </section>
      <section className="panel access-panel demo-panel"><div className="panel-heading"><span className="heading-icon"><BarChart3 size={19} /></span>
        <div><h2>Explore a sample report</h2><p>30 sample attempts across 8 students and 2 classes.</p></div></div>
        <Button variant="primary" onClick={() => setDemo(true)}><BarChart3 size={17} />Use demo data</Button>
      </section>
    </div> : <>
      <div className="report-controls">
        <label className="class-filter"><Layers3 size={17} /> Class
          <span className="select-wrap"><select value={selectedClass} onChange={event => setSelectedClass(event.target.value)}>
            <option value="">All {demo ? 'demo ' : ''}classes</option>
            {classIds.map(id => <option value={id} key={id}>{classLabel(id)}</option>)}
          </select><ChevronDown size={15} /></span>
        </label>
        {pending && <span role="status" className="muted">Fetching metadata…</span>}
        {!demo && !pending && <Button variant="ghost" onClick={() => setDemo(true)} className="subtle-link">Use demo data</Button>}
      </div>
      {error && <p className="notice" role="alert"><CircleAlert size={16} />{error}</p>}
      <div className="report-summary">
        <section className="panel weakness-hero">
          <div><span className="heading-icon warning-icon"><Target size={20} /></span><h2>#1 Major Class Weakness</h2></div>
          <strong>{major ? errorLabels[major.type] : 'No weakness recorded'}</strong>
          <p>{major ? `${major.count} first errors · ${percentage(major.count, summary.errors)}% of flagged attempts` : 'A pattern appears when a derivation has a flagged transition.'}</p>
          <div className="bar" aria-hidden="true"><i style={{ width: percentage(major?.count ?? 0, summary.errors) + '%' }} /></div>
        </section>
        <section className="panel secondary-panel">
          <div className="panel-heading"><span className="heading-icon"><BarChart3 size={18} /></span><div><h2>Secondary weaknesses</h2><p>Ranked by first-error count</p></div></div>
          {summary.weaknesses.length > 1 ? <ol className="secondary-list">
            {summary.weaknesses.slice(1).map(({ type, count }) => <li key={type}><span>{errorLabels[type]}</span><strong>{count}</strong></li>)}
          </ol> : <p className="muted">No secondary weaknesses to show.</p>}
        </section>
      </div>
      <div className="metrics">
        <Metric icon={<Activity size={17} />} label="Attempts" value={summary.attempts} />
        <Metric icon={<Users size={17} />} label="Students" value={summary.students.length} />
        <Metric icon={<CircleAlert size={17} />} label="Flagged attempts" value={summary.errors} />
        <Metric icon={<ShieldCheck size={17} />} label="Fully valid" value={percentage(summary.attempts - summary.errors, summary.attempts) + '%'} />
      </div>
      <section className="panel roster-panel">
        <div className="roster-heading">
          <div className="panel-heading"><span className="heading-icon"><Users size={19} /></span>
            <div><h2>Per-Student Trouble Report</h2><p>{visible.length} of {summary.students.length} students</p></div></div>
          <div className="roster-controls">
            <label className="search-field"><Search size={17} /><input aria-label="Search students or error types" placeholder="Search students" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <label className="select-wrap"><ListFilter size={16} /><select aria-label="Sort student report" value={sort} onChange={event => setSort(event.target.value as Sort)}>
              <option value="errors">Most errors</option><option value="attempts">Most attempts</option><option value="name">Name / ID</option><option value="recent">Most recent</option>
            </select><ChevronDown size={15} /></label>
          </div>
        </div>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Attempts</th><th scope="col">Errors</th><th scope="col">Trouble breakdown</th><th scope="col">Latest attempt</th></tr></thead>
          <tbody>{visible.map(student => <tr key={student.id}>
            <th scope="row">{student.name}</th><td>{student.classes.map(classLabel).join(', ')}</td><td>{student.attempts}</td><td>{student.errors}</td>
            <td><div className="trouble-tags">{student.trouble.length ? student.trouble.map(({ type, count }) =>
              <span className="count-chip" key={type}>{errorLabels[type]} <strong>{count}</strong></span>) : '—'}</div></td>
            <td>{dateLabel(student.latest)}</td>
          </tr>)}</tbody>
        </table></div>
        {!visible.length && <p className="table-empty">{search ? 'No students match your search.' : 'No attempts to show.'}</p>}
      </section>
      {view === 'admin' && <section className="panel admin-panel">
        <div className="panel-heading"><span className="heading-icon"><Cpu size={19} /></span>
          <div><h2>Device and model audit</h2><p>Runtime health and A/B telemetry for the selected scope</p></div></div>
        <div className="metrics">
          <Metric icon={<Cpu size={17} />} label="High tier" value={summary.devices.high} />
          <Metric icon={<Cpu size={17} />} label="Constrained tier" value={summary.devices.constrained} />
          <Metric icon={<Activity size={17} />} label="Runtime ready" value={summary.ready} />
          <Metric icon={<CircleAlert size={17} />} label="Runtime unavailable" value={summary.unavailable} />
        </div>
        <div className="table-scroll"><table><thead><tr><th>Variant</th><th>Attempts</th><th>Model hints</th><th>Rule-based hints</th><th>Unavailable</th><th>Mean latency</th></tr></thead>
          <tbody>{(Object.keys(models) as ModelId[]).map(id => {
            const stats = summary.variants[id];
            return <tr key={id}><th scope="row">{models[id].variant} · {models[id].label}</th><td>{stats.attempts}</td>
              <td>{stats.modelHints}</td><td>{stats.templateHints}</td><td>{stats.unavailable}</td>
              <td>{stats.attempts ? Math.round(stats.durationMs / stats.attempts) + ' ms' : '—'}</td></tr>;
          })}</tbody></table></div>
        <h3>Cross-class patterns</h3>
        <div className="table-scroll"><table><thead><tr><th>Class</th><th>Attempts</th><th>Flagged</th><th>Leading weakness</th></tr></thead>
          <tbody>{summary.classes.map(group => <tr key={group.id}><th scope="row">{classLabel(group.id)}</th>
            <td>{group.attempts}</td><td>{group.errors}</td><td>{group.weaknesses[0] ? errorLabels[group.weaknesses[0].type] : '—'}</td></tr>)}</tbody></table></div>
      </section>}
    </>}
  </main>;
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return <div className="panel metric"><span>{icon}{label}</span><strong>{value}</strong></div>;
}
