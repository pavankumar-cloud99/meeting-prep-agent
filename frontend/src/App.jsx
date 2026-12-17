import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCheck, ChevronDown,
  CircleHelp, Clock3, Command, FileText, FolderOpen, LayoutDashboard, LoaderCircle,
  Pencil, Plus, Search, Send, Sparkles, Target, Users, X, Zap,
} from 'lucide-react'
import { api } from './api'

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(value)) : 'Date not set'
const timeLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : 'Any time'
const todayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase()

function App() {
  const [meetings, setMeetings] = useState([])
  const [tasks, setTasks] = useState([])
  const [active, setActive] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editingMeeting, setEditingMeeting] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [search, setSearch] = useState('')
  const [taskText, setTaskText] = useState('')
  const [memoryConnected, setMemoryConnected] = useState(null)

  async function refresh() {
    setLoading(true)
    try {
      const [meetingData, taskData] = await Promise.all([api.meetings(), api.tasks()])
      setMeetings(meetingData); setTasks(taskData); setError('')
    } catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])
  useEffect(() => { api.memoryStatus().then((status) => setMemoryConnected(status.connected)).catch(() => setMemoryConnected(false)) }, [])

  async function openMemoryLibrary() {
    setBusy('memory')
    try {
      const response = await api.searchMemory('Recent meeting discussions, decisions, people, commitments, and follow-ups')
      setResult({ title: 'Your meeting memory', meeting: 'Relevant discussions recalled from Hindsight.', type: 'memory', memory_context: response.memories, memories_used: response.memories.length })
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function askMemoryQuestion(question) {
    setBusy('ask'); setError('')
    try {
      const response = await api.askMemory(question)
      setResult({ ...response, title: 'Answer from your meeting memory', meeting: `Question: ${question}`, type: 'answer' })
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  const upcoming = useMemo(() => meetings.filter((m) => m.scheduled_at && new Date(m.scheduled_at) >= new Date()).sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)), [meetings])
  const filteredMeetings = useMemo(() => meetings.filter((m) => `${m.title} ${(m.attendees || []).join(' ')}`.toLowerCase().includes(search.toLowerCase())), [meetings, search])
  const openTasks = tasks.filter((task) => task.status === 'open')
  const nextMeeting = upcoming[0]

  async function saveMeeting(data) {
    setBusy('save')
    try {
      if (editingMeeting) await api.updateMeeting(editingMeeting.id, data)
      else await api.createMeeting(data)
      setModal(false); setEditingMeeting(null); await refresh()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  async function addTask(event) {
    event.preventDefault(); if (!taskText.trim()) return
    try { await api.createTask({ title: taskText.trim(), meeting_id: nextMeeting?.id || null }); setTaskText(''); await refresh() } catch (err) { setError(err.message) }
  }
  async function toggleTask(task) {
    try { await api.updateTask(task.id, { status: task.status === 'done' ? 'open' : 'done' }); await refresh() } catch (err) { setError(err.message) }
  }
  async function addActionItems(items, meetingId) {
    try {
      for (const title of items) await api.createTask({ title, meeting_id: meetingId })
      setResult((current) => current ? { ...current, action_items: [], action_items_added: true } : current)
      await refresh()
    } catch (err) { setError(err.message) }
  }
  async function generate(type, meeting) {
    setBusy(type); setResult(null); setError('')
    try {
      const response = type === 'briefing'
        ? await api.briefing({ title: meeting.title, attendees: meeting.attendees, agenda: meeting.notes, scheduled_at: meeting.scheduled_at })
        : await api.summarize({ title: meeting.title, attendees: meeting.attendees, notes: meeting.notes, meeting_id: meeting.id })
      setResult({ ...response, title: type === 'briefing' ? 'Your meeting brief' : 'Meeting summary', meeting: meeting.title, meeting_id: meeting.id, type })
      if (type === 'summary') await refresh()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sparkles size={19} strokeWidth={2.2} /></div><div><strong>memo<span>wise</span></strong><small>MEETING INTELLIGENCE</small></div></div>
      <div className="workspace-switch"><div className="workspace-avatar">N</div><div className="workspace-copy"><strong>Northstar Studio</strong><span>Free workspace</span></div><ChevronDown size={15} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav">
        <button className={active === 'overview' ? 'nav-item active' : 'nav-item'} onClick={() => setActive('overview')}><LayoutDashboard size={17} />Overview</button>
        <button className={active === 'meetings' ? 'nav-item active' : 'nav-item'} onClick={() => setActive('meetings')}><CalendarDays size={17} />Meetings<span className="nav-count">{meetings.length}</span></button>
        <button className={active === 'tasks' ? 'nav-item active' : 'nav-item'} onClick={() => setActive('tasks')}><CheckCheck size={17} />Follow-ups{openTasks.length > 0 && <span className="nav-dot" />}</button>
        <button className="nav-item" onClick={openMemoryLibrary}><FolderOpen size={17} />Memory library</button>
      </nav>
      <div className="sidebar-spacer" />
      <div className="memory-card"><div className="memory-card-icon"><Sparkles size={15} /></div><div className="memory-card-title">Your memory is growing</div><p>Every conversation makes your next meeting a little smarter.</p><div className="memory-stats"><span>{memoryConnected === null ? <><i className="online-dot" />Checking memory</> : memoryConnected ? <><i className="online-dot" />Hindsight connected</> : <>Hindsight unavailable</>}</span><ArrowUpRight size={14} /></div></div>
      <div className="sidebar-bottom"><button className="nav-item"><CircleHelp size={17} />Help & support</button><div className="user-profile"><div className="profile-avatar">JD</div><div className="profile-copy"><strong>Jamie Davis</strong><span>Workspace admin</span></div><ChevronDown size={15} /></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{active === 'overview' ? 'Overview' : active === 'meetings' ? 'Meetings' : 'Follow-ups'}</strong></div><div className="top-actions"><div className="memory-pill"><span className={memoryConnected ? 'pulse-dot' : 'pulse-dot offline-dot'} />{memoryConnected === null ? 'Checking memory' : memoryConnected ? 'Memory connected' : 'Memory offline'}</div><button className="avatar-button">JD</button></div></header>
      <div className="page-content">
        <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line" />{todayLabel}</div><h1>{active === 'overview' ? <>Make every meeting<br /><em>count.</em></> : active === 'meetings' ? <>Your meeting<br /><em>space.</em></> : <>Keep momentum<br /><em>moving.</em></>}</h1><p className="welcome-sub">{active === 'overview' ? 'A little context goes a long way. Here’s what’s on your radar.' : active === 'meetings' ? 'All your conversations, connected by what matters.' : 'Small commitments. Real progress. Keep the loop closed.'}</p></div><button className="primary-button" onClick={() => setModal(true)}><Plus size={17} />New meeting</button></section>
        {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError('')}><X size={15} /></button></div>}

        {active === 'overview' && <>
          <section className="hero-panel"><div className="hero-content"><div className="hero-tag"><span className="hero-tag-dot" />UP NEXT</div>{nextMeeting ? <><h2>{nextMeeting.title}</h2><p className="hero-when"><CalendarDays size={15} />{dateLabel(nextMeeting.scheduled_at)}<span className="when-divider">·</span><Clock3 size={15} />{timeLabel(nextMeeting.scheduled_at)}</p><div className="attendee-stack">{nextMeeting.attendees.slice(0, 4).map((person, idx) => <span key={person} className={`stack-avatar stack-${idx % 4}`} title={person}>{initials(person)}</span>)}{nextMeeting.attendees.length > 4 && <span className="stack-more">+{nextMeeting.attendees.length - 4}</span>}<span className="attendee-label">{nextMeeting.attendees.length ? `${nextMeeting.attendees.length} people` : 'No attendees added'}</span></div><button className="brief-button" disabled={!!busy} onClick={() => generate('briefing', nextMeeting)}>{busy === 'briefing' ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />}Prepare with AI <ArrowRight size={15} /></button></> : <><h2>Your next great<br />conversation starts here.</h2><p className="hero-description">Add a meeting to get a thoughtful briefing built from what you’ve discussed before.</p><button className="brief-button" onClick={() => setModal(true)}><Plus size={15} />Add a meeting <ArrowRight size={15} /></button></>}</div><div className="hero-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-core"><Sparkles size={28} /></div><div className="art-node node-a"><Users size={15} /></div><div className="art-node node-b"><Check size={15} /></div><div className="art-node node-c"><FileText size={15} /></div><div className="art-caption">CONTEXT, CONNECTED</div></div><div className="hero-grain" /></section>
          <section className="stats-grid"><div className="stat-card"><div className="stat-top"><span className="stat-label">UPCOMING MEETINGS</span><div className="stat-icon lilac"><CalendarDays size={17} /></div></div><div className="stat-value">{upcoming.length}<span className="stat-suffix">scheduled</span></div><div className="stat-foot"><span className="mini-bar"><i style={{ width: `${Math.min(100, upcoming.length * 16)}%` }} /></span><span>This month</span></div></div><div className="stat-card"><div className="stat-top"><span className="stat-label">OPEN FOLLOW-UPS</span><div className="stat-icon peach"><Target size={17} /></div></div><div className="stat-value">{openTasks.length}<span className="stat-suffix">to close</span></div><div className="stat-foot"><span className="stat-foot-good"><ArrowDownRight size={14} />Keep the momentum</span></div></div><div className="stat-card"><div className="stat-top"><span className="stat-label">MEETINGS SAVED</span><div className="stat-icon mint"><Zap size={17} /></div></div><div className="stat-value">{meetings.length}<span className="stat-suffix">in this workspace</span></div><div className="stat-foot"><span className="stat-foot-good">{memoryConnected ? <><span className="online-dot" />Connected with Hindsight</> : 'Hindsight status shown above'}</span></div></div></section>
          <section className="content-grid"><div className="content-card meetings-card"><div className="section-heading"><div><div className="section-kicker">ON YOUR CALENDAR</div><h3>Upcoming meetings</h3></div><button className="text-link" onClick={() => setActive('meetings')}>View all <ArrowRight size={14} /></button></div>{loading ? <LoadingLine /> : upcoming.length ? <div className="meeting-list">{upcoming.slice(0, 4).map((meeting) => <MeetingRow key={meeting.id} meeting={meeting} onBrief={() => generate('briefing', meeting)} busy={busy} />)}</div> : <EmptyMeetings onAdd={() => setModal(true)} />}</div><div className="content-card tasks-card"><div className="section-heading"><div><div className="section-kicker">THINGS IN MOTION</div><h3>Follow-ups <span className="tiny-count">{openTasks.length}</span></h3></div><button className="more-button" onClick={() => setActive('tasks')}>•••</button></div><form className="quick-add" onSubmit={addTask}><Plus size={16} /><input value={taskText} onChange={(e) => setTaskText(e.target.value)} placeholder="Add a follow-up..." aria-label="Add a follow-up" /><button aria-label="Save follow-up"><Send size={15} /></button></form><div className="task-list">{openTasks.slice(0, 4).map((task) => <TaskRow key={task.id} task={task} onToggle={() => toggleTask(task)} />)}{!loading && openTasks.length === 0 && <div className="empty-inline"><span className="empty-check"><Check size={14} /></span><span>All caught up. Nice work.</span></div>}</div><button className="all-tasks-link" onClick={() => setActive('tasks')}>See all follow-ups <ArrowRight size={14} /></button></div></section>
          <section className="memory-banner"><div className="memory-banner-icon"><Sparkles size={18} /></div><div><strong>Your meetings remember.</strong><p>Hindsight connects the dots between conversations, so nothing important slips through.</p></div><button onClick={() => setActive('meetings')}>Explore your history <ArrowRight size={15} /></button></section>
        </>}

        {active === 'meetings' && <section className="content-card full-card"><div className="section-heading"><div><div className="section-kicker">YOUR CONVERSATION HISTORY</div><h3>All meetings</h3></div><label className="search-field"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search meetings" /></label></div>{loading ? <LoadingLine /> : filteredMeetings.length ? <div className="meeting-list">{filteredMeetings.map((meeting) => <MeetingRow key={meeting.id} meeting={meeting} onBrief={() => generate(meeting.scheduled_at && new Date(meeting.scheduled_at) > new Date() ? 'briefing' : 'summary', meeting)} onEdit={() => { setEditingMeeting(meeting); setModal(true) }} busy={busy} onDelete={async () => { await api.removeMeeting(meeting.id); await refresh() }} />)}</div> : <EmptyMeetings onAdd={() => setModal(true)} />}</section>}

        {active === 'tasks' && <section className="content-card full-card"><div className="section-heading"><div><div className="section-kicker">THINGS IN MOTION</div><h3>Follow-ups</h3></div></div><form className="quick-add task-add-wide" onSubmit={addTask}><Plus size={16} /><input value={taskText} onChange={(e) => setTaskText(e.target.value)} placeholder="What needs to happen next?" aria-label="Add a follow-up" /><button aria-label="Save follow-up"><Send size={15} /></button></form><div className="task-list">{tasks.map((task) => <TaskRow key={task.id} task={task} onToggle={() => toggleTask(task)} onDelete={async () => { await api.removeTask(task.id); await refresh() }} />)}{!loading && tasks.length === 0 && <div className="empty-inline">No follow-ups yet. Add one above.</div>}</div></section>}
      </div>
      <footer className="footer"><span>MADE FOR THE MOMENTS THAT MOVE WORK FORWARD</span><span><span className="online-dot" />WORKSPACE READY</span></footer>
    </main>

    {modal && <MeetingModal meeting={editingMeeting} onClose={() => { setModal(false); setEditingMeeting(null) }} onSave={saveMeeting} busy={busy === 'save'} />}
    {result && <ResultPanel result={result} onClose={() => setResult(null)} onAddActionItems={addActionItems} onAskMemory={askMemoryQuestion} />}
    {busy && <div className="toast"><LoaderCircle className="spin" size={15} />{busy === 'briefing' ? 'Gathering context from your memory…' : busy === 'summary' ? 'Writing your summary…' : busy === 'memory' ? 'Searching Hindsight memory…' : busy === 'ask' ? 'Searching and answering from meeting memory…' : 'Saving meeting…'}</div>}
  </div>
}

function MeetingRow({ meeting, onBrief, onEdit, busy, onDelete }) {
  const date = meeting.scheduled_at ? new Date(meeting.scheduled_at) : new Date(meeting.created_at)
  const future = meeting.scheduled_at && date > new Date()
  return <div className="meeting-row"><div className="date-tile"><span>{new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date).toUpperCase()}</span><strong>{new Intl.DateTimeFormat(undefined, { day: '2-digit' }).format(date)}</strong></div><div className="meeting-row-main"><strong>{meeting.title}</strong><span><Clock3 size={13} />{timeLabel(meeting.scheduled_at)}<span className="row-dot">·</span>{meeting.attendees.length ? `${meeting.attendees.slice(0, 2).join(', ')}${meeting.attendees.length > 2 ? ` +${meeting.attendees.length - 2}` : ''}` : 'No attendees'}</span></div><div className="row-right"><span className={future ? 'meeting-status upcoming-status' : 'meeting-status'}>{future ? 'UPCOMING' : 'PAST'}</span><button className="row-action" disabled={!!busy || !meeting.notes} onClick={onBrief}>{busy ? <LoaderCircle className="spin" size={14} /> : <Sparkles size={14} />}<span>{future ? 'Brief' : 'Summary'}</span></button>{onEdit && <button className="icon-quiet" onClick={onEdit} aria-label={`Edit ${meeting.title}`} title="Edit meeting"><Pencil size={14} /></button>}{onDelete && <button className="icon-quiet" onClick={onDelete} aria-label={`Delete ${meeting.title}`} title="Delete meeting"><X size={15} /></button>}</div></div>
}
function TaskRow({ task, onToggle, onDelete }) { return <div className={`task-row ${task.status === 'done' ? 'task-done' : ''}`}><button className="task-check" onClick={onToggle} aria-label={task.status === 'done' ? 'Reopen task' : 'Complete task'}>{task.status === 'done' && <Check size={13} />}</button><div className="task-copy"><strong>{task.title}</strong><span>{task.owner || (task.meeting_id ? 'Linked to a meeting' : 'No owner assigned')}{task.due_date && ` · Due ${task.due_date}`}</span></div>{onDelete && <button className="icon-quiet" onClick={onDelete} aria-label="Delete task"><X size={15} /></button>}</div> }
function EmptyMeetings({ onAdd }) { return <div className="empty-state"><div className="empty-illustration"><CalendarDays size={23} /></div><strong>Nothing on the calendar yet</strong><span>Add your first meeting and start building context that carries forward.</span><button onClick={onAdd}><Plus size={15} />Add a meeting</button></div> }
function LoadingLine() { return <div className="loading-line"><LoaderCircle className="spin" size={16} />Loading your workspace…</div> }

function MeetingModal({ meeting, onClose, onSave, busy }) {
  const [title, setTitle] = useState(meeting?.title || ''); const [attendees, setAttendees] = useState((meeting?.attendees || []).join(', ')); const [date, setDate] = useState(meeting?.scheduled_at ? new Date(new Date(meeting.scheduled_at).getTime() - new Date(meeting.scheduled_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''); const [notes, setNotes] = useState(meeting?.notes || '')
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="meeting-modal" onSubmit={(e) => { e.preventDefault(); onSave({ title: title.trim(), attendees: attendees.split(',').map((name) => name.trim()).filter(Boolean), scheduled_at: date ? new Date(date).toISOString() : null, notes }) }}><div className="modal-heading"><div><div className="section-kicker">{meeting ? 'UPDATE YOUR WORKSPACE' : 'ADD TO YOUR WORKSPACE'}</div><h3>{meeting ? 'Edit meeting' : 'New meeting'}</h3></div><button type="button" className="icon-quiet" onClick={onClose}><X size={18} /></button></div><label className="field-label">Meeting name<input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Product roadmap sync" /></label><label className="field-label">Attendees <span>Separate names with commas</span><input value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="Jamie Davis, Morgan Lee" /></label><label className="field-label">Date & time <span>Optional</span><input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></label><label className="field-label">Notes or agenda <span>Stored in long-term memory</span><textarea rows="5" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add agenda items, notes, or anything worth remembering…" /></label><div className="modal-memory-note"><Sparkles size={15} /><span>Your notes will be saved and added to meeting memory.</span></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy || !title.trim()}>{busy ? <LoaderCircle className="spin" size={16} /> : meeting ? <Check size={16} /> : <Plus size={16} />}{meeting ? 'Save changes' : 'Save meeting'}</button></div></form></div>
}
function ResultPanel({ result, onClose, onAddActionItems, onAskMemory }) { const [question, setQuestion] = useState(''); return <div className="result-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><aside className="result-panel"><div className="result-top"><div className="result-mark"><Sparkles size={17} /></div><button className="icon-quiet" onClick={onClose}><X size={18} /></button></div><div className="section-kicker">{result.type === 'briefing' ? 'PREPARED WITH YOUR MEMORY' : result.type === 'summary' ? 'GENERATED FROM YOUR NOTES' : result.type === 'answer' ? 'GROUNDED IN HINDSIGHT' : 'RECALLED FROM HINDSIGHT'}</div><h2>{result.title}</h2><p className="result-meeting">{result.meeting}</p>{['memory', 'answer'].includes(result.type) && <form className="memory-question-form" onSubmit={(event) => { event.preventDefault(); if (question.trim()) onAskMemory(question.trim()) }}><input aria-label="Ask about previous meetings" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about previous meetings…" /><button disabled={question.trim().length < 3}><Send size={14} />Ask</button></form>}{result.content && <div className="result-content">{result.content.split('\n').map((line, index) => line.startsWith('#') ? <h3 key={index}>{line.replace(/^#+\s*/, '')}</h3> : line.trim() ? <p key={index}>{line}</p> : null)}</div>}{result.action_items?.length > 0 && <div className="action-suggestions"><div className="section-kicker">SUGGESTED FOLLOW-UPS</div>{result.action_items.map((item, index) => <div className="suggested-action" key={index}><Check size={13} /><span>{item}</span></div>)}<button onClick={() => onAddActionItems(result.action_items, result.meeting_id)}><Plus size={14} />Add to follow-ups</button></div>}{result.action_items_added && <div className="source-empty"><Check size={14} />Suggested follow-ups added to your task list.</div>}{result.memory_context?.length > 0 ? <div className="memory-sources"><div className="memory-sources-head"><div><div className="section-kicker">CONNECTED CONTEXT</div><strong>{result.memories_used} {result.memories_used === 1 ? 'memory' : 'memories'} from past meetings</strong></div><div className="source-icon"><Command size={15} /></div></div>{result.memory_context.slice(0, 5).map((item, i) => <div className="source-item" key={i}><span className="source-mark">{String(i + 1).padStart(2, '0')}</span><p>{item}</p></div>)}</div> : result.type === 'memory' ? <div className="source-empty"><Sparkles size={15} />No relevant meeting memories were returned by Hindsight.</div> : result.type === 'summary' && <div className="source-empty"><Sparkles size={15} />No previous meeting context matched this discussion yet.</div>}{result.type === 'answer' && result.memories_used === 0 && <div className="source-empty"><Sparkles size={15} />Hindsight found no matching memory, so no answer was generated.</div>}<div className="result-footer"><span><span className="online-dot" />{result.type === 'memory' ? 'Retrieved from Hindsight' : 'Powered by Groq + Hindsight'}</span><button onClick={onClose}>Done <Check size={14} /></button></div></aside></div> }

export default App
