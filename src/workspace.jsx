import React, { useEffect, useMemo, useState } from 'react'
import { ArrowDownWideNarrow, ArrowRight, BookOpen, Check, ChevronRight, Clock3, FileText, GraduationCap, ListOrdered, Plus, Presentation, RefreshCw, Search, ShieldCheck, Trash2, UsersRound } from 'lucide-react'
import { api, dateLabel, Modal, Notice, PasswordField, semesterLabel, SubmitButton, useSubmission, yearLabel } from './ui.jsx'

function useRecords(path, key, revision, onExpired) {
  const [state, setState] = useState({ path: null, items: [], error: '', loading: false })
  useEffect(() => {
    if (!path) return
    let current = true
    setState((last) => ({ path, items: last.path === path ? last.items : [], error: '', loading: true }))
    api(path).then((result) => {
      if (current) setState({ path, items: result[key], error: '', loading: false })
    }, (error) => {
      if (!current) return
      if (error.status === 401) onExpired()
      setState((last) => ({ ...last, error: error.message, loading: false }))
    })
    return () => { current = false }
  }, [path, key, revision, onExpired])
  return state.path === path ? state : { items: [], error: '', loading: Boolean(path) }
}

function Empty({ icon: Icon = FileText, title, children }) {
  return <div className="empty"><div className="empty-icon"><Icon size={24} strokeWidth={1.55} /></div><h3>{title}</h3><p>{children}</p></div>
}

function SectionTitle({ title, description, children }) {
  return <div className="section-title"><div><h2>{title}</h2><p>{description}</p></div>{children}</div>
}

function Grades({ records, teacher, onGradeAction, onRefresh, hasStudent }) {
  const [year, setYear] = useState('all')
  const [semester, setSemester] = useState('all')
  const years = useMemo(() => [...new Set(records.items.map((grade) => grade.year))], [records.items])
  const actualYear = years.includes(Number(year)) ? year : 'all'
  const filtered = records.items.filter((grade) => (actualYear === 'all' || grade.year === Number(actualYear)) && (semester === 'all' || grade.semester === Number(semester)))
  const average = filtered.length ? Math.round(filtered.reduce((sum, grade) => sum + grade.score, 0) / filtered.length * 10) / 10 : null
  return <>
    <div className="filters">
      <label className="field">School year<select value={actualYear} onChange={(event) => setYear(event.target.value)}><option value="all">All school years</option>{years.map((value) => <option key={value} value={value}>{yearLabel(value)}</option>)}</select></label>
      <label className="field">Semester<select value={semester} onChange={(event) => setSemester(event.target.value)}><option value="all">All semesters</option><option value="1">Semester 1</option><option value="2">Semester 2</option></select></label>
      <div className="metric"><span>Average grade</span><strong>{average == null ? '—' : `${average}%`}</strong></div>
    </div>
    <Notice>{records.error}</Notice>
    {records.error && <button type="button" className="button secondary" onClick={onRefresh}><RefreshCw size={16} /> Try again</button>}
    {records.loading && !records.items.length ? <p className="loading-state" role="status">Loading grades…</p>
      : !filtered.length && !records.error ? <Empty icon={BookOpen} title={records.items.length ? 'No grades match these filters' : 'No grades to show yet'}>{records.items.length ? 'Choose a different school year or semester.' : teacher ? (hasStudent ? 'Add a grade to start this student’s academic record.' : 'Add a student account before entering grades.') : 'Your grades appear here when a teacher adds them.'}</Empty>
        : filtered.length > 0 && <div className="table-scroll"><table><thead><tr><th>Subject</th><th>School year</th><th>Semester</th><th>Grade</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>
          {filtered.map((grade) => <tr key={grade.id}><td className="table-name">{grade.subject}</td><td>{yearLabel(grade.year)}</td><td>{semesterLabel(grade.semester)}</td><td><span className="grade-chip">{grade.score}%</span></td><td className="row-action"><button type="button" className="text-button" onClick={() => onGradeAction(grade)}>{teacher ? 'Edit grade' : 'Request review'}<ChevronRight size={16} /></button></td></tr>)}
        </tbody></table></div>}
  </>
}

function Roster({ records, search, onSearch, onRemove, onChoose, onRefresh }) {
  const query = search.trim().toLowerCase()
  const results = records.items.filter((student) => [student.name, student.schoolId, student.email].some((value) => value.toLowerCase().includes(query)))
  return <>
    <label className="field roster-search"><span className="sr-only">Search students</span><div className="field-icon"><Search size={17} /><input type="search" placeholder="Search by name, school ID, or email" value={search} onChange={(event) => onSearch(event.target.value)} /></div></label>
    <Notice>{records.error}</Notice>
    {records.error && <button type="button" className="button secondary" onClick={onRefresh}><RefreshCw size={16} /> Try again</button>}
    {records.loading && !records.items.length ? <p className="loading-state" role="status">Loading students…</p>
      : !results.length && !records.error ? <Empty icon={UsersRound} title={query ? 'No matching students' : 'No student accounts yet'}>{query ? 'Try a different name, school ID, or email.' : 'Add a student to give them access to the school portal.'}</Empty>
        : results.length > 0 && <div className="table-scroll"><table><thead><tr><th>Student</th><th>School ID</th><th>Email</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {results.map((student) => <tr key={student.id}><td className="table-name">{student.name}</td><td>{student.schoolId}</td><td>{student.email}</td><td className="row-action"><button type="button" className="text-button" onClick={() => onChoose(student.id)}>View grades <ChevronRight size={16} /></button><button type="button" className="icon-button danger-icon" aria-label={`Remove ${student.name}`} onClick={() => onRemove(student)}><Trash2 size={17} /></button></td></tr>)}
        </tbody></table></div>}
  </>
}

function Queue({ records, teacher, onComplete, onChoose, onRefresh, onGrades }) {
  return <>
    <div className="queue-tools"><span><ArrowDownWideNarrow size={17} /> {teacher ? 'First in, first out · oldest requests first' : 'Requests are handled in the order received'}</span><button type="button" className="text-button" disabled={records.loading} onClick={onRefresh}><RefreshCw size={16} /> Refresh</button></div>
    <Notice>{records.error}</Notice>
    {records.loading && !records.items.length ? <p className="loading-state" role="status">Loading grade reviews…</p>
      : !records.items.length && !records.error ? <><Empty icon={ListOrdered} title={teacher ? 'The queue is empty' : 'No review requests yet'}>{teacher ? 'Student grade review requests appear here in the order they arrive.' : 'Open your grades and request a review on any subject.'}</Empty>
        {!teacher && <div className="center-action"><button className="button secondary" type="button" onClick={onGrades}>View my grades <ArrowRight size={17} /></button></div>}</>
        : <ol className="queue-list">{records.items.map((review, index) => <li key={review.id} className="queue-entry">
          <div className="queue-number" aria-hidden="true">{teacher ? String(index + 1).padStart(2, '0') : review.completedAt ? <Check size={19} /> : <Clock3 size={19} />}</div>
          <div className="queue-detail"><h3>{review.subject}</h3><p className="queue-meta">{teacher ? `${review.studentName} · ${review.schoolId} · ` : ''}{yearLabel(review.year)} · {semesterLabel(review.semester)} · {dateLabel(review.queuedAt)}</p><p className="queue-message">{review.message}</p></div>
          <div className="queue-action"><span className={`status-chip${review.completedAt ? ' completed' : ''}`}>{review.completedAt ? 'Reviewed' : teacher && index === 0 ? 'Up next' : 'In queue'}</span>
            {teacher && index === 0 && <><button type="button" className="text-button" onClick={() => onChoose(review.studentId)}>Open grades <ChevronRight size={16} /></button><button type="button" className="button primary compact" onClick={() => onComplete(review)}>Mark reviewed <Check size={16} /></button></>}</div>
        </li>)}</ol>}
  </>
}

function Teachers({ records, onRefresh, onAdd }) {
  return <>
    <SectionTitle title="Teachers" description="Manage which staff members can sign in as teachers.">
      <button className="button primary" type="button" onClick={onAdd}><Plus size={18} /> Add teacher</button>
    </SectionTitle>
    {records.error ? <div className="teacher-list-error">
      <Notice>{records.error}</Notice>
      <button type="button" className="button secondary" onClick={onRefresh}><RefreshCw size={16} /> Try again</button>
    </div> : records.loading && !records.items.length ? <p className="loading-state" role="status">Loading teacher accounts…</p>
      : !records.items.length ? <Empty icon={Presentation} title="No teacher accounts yet">Choose Add teacher to give a staff member access to the portal.</Empty> : null}
    {records.items.length > 0 && <div className="table-scroll"><table className="teachers-table">
      <caption className="sr-only">Teacher accounts</caption>
      <thead><tr><th scope="col">Name</th><th scope="col">Email address</th><th scope="col">Access</th></tr></thead>
      <tbody>{records.items.map((account) => <tr key={account.id}>
        <td className="table-name">{account.name || 'Name not set'}</td><td>{account.email || 'Email not set'}</td>
        <td>{account.admin ? <span className="grade-chip administrator-chip"><ShieldCheck size={14} aria-hidden="true" /> Administrator</span> : 'Teacher'}</td>
      </tr>)}</tbody>
    </table></div>}
  </>
}

function WorkspaceDialog({ action, onClose, onSuccess, onExpired }) {
  const { pending, error, run } = useSubmission()
  const { type, item } = action
  const titles = { teacher: 'Add teacher', student: 'Add student', grade: item ? 'Edit grade' : 'Add grade', remove: 'Remove student?', review: 'Request a grade review', complete: 'Mark request reviewed?' }
  const descriptions = {
    teacher: 'Create an account the teacher can use right away. Use an email they can access for password resets.',
    student: 'Use the student’s school ID and email. If they already have a verified basic account at that email, it will be linked to this record.',
    grade: 'Save a percentage grade for a subject, school year, and semester.',
    remove: `Remove ${item?.name ?? ''} from the active roster and revoke their portal access. Their academic record is retained.`,
    review: item ? `Explain what you’d like checked for ${item.subject}. Requests are handled in the order they arrive.` : '',
    complete: 'Only the oldest waiting request can leave the queue. The student sees it marked as reviewed.',
  }

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await run(async () => {
      try {
        if (type === 'student') {
          const result = await api('/api/students/create', Object.fromEntries(form))
          onSuccess(result.linkedExisting ? 'Account linked. The student can sign in with their school ID and existing password.'
            : result.emailSent ? 'Student account created. A password setup email was sent.' : 'Student account created. Ask the student to use Forgot password to set up access.')
        } else if (type === 'teacher') {
          await api('/api/admin/teachers', Object.fromEntries(form))
          onSuccess('Teacher account created. They can now sign in on the Teacher tab.')
        } else if (type === 'grade') {
          await api('/api/grades', { studentId: action.studentId, year: Number(form.get('year')), semester: Number(form.get('semester')), subject: form.get('subject'), score: Number(form.get('score')) })
          onSuccess('Grade saved.')
        } else if (type === 'remove') {
          await api('/api/students/remove', { studentId: item.id })
          onSuccess('Student removed from the active roster.')
        } else if (type === 'review') {
          await api('/api/reviews/join', { gradeId: item.id, message: form.get('message') })
          onSuccess('Your review request joined the queue.')
        } else if (type === 'complete') {
          await api('/api/reviews/complete', { id: item.id })
          onSuccess('Request marked as reviewed and removed from the queue.')
        }
      } catch (failure) {
        if (failure.status === 401) onExpired()
        throw failure
      }
    })
  }

  const schoolYear = new Date().getFullYear() - (new Date().getMonth() < 7 ? 1 : 0)
  return <Modal title={titles[type]} description={descriptions[type]} onClose={onClose}>
    <form className="dialog-form" onSubmit={submit}>
      {type === 'teacher' && <>
        <label className="field">Full name<input name="name" autoComplete="off" maxLength={100} required /></label>
        <label className="field">Email address<input name="email" type="email" autoComplete="off" placeholder="name@example.com" maxLength={254} required /></label>
        <div className="field"><label htmlFor="teacher-password">Password</label>
          <PasswordField id="teacher-password" newPassword describedBy="teacher-password-hint" />
          <p className="field-hint" id="teacher-password-hint">Use at least 8 characters. Share the password privately with the teacher.</p>
        </div>
      </>}
      {type === 'student' && <>
        <label className="field">Full name<input name="name" autoComplete="off" maxLength={100} required /></label>
        <label className="field">School ID<input name="schoolId" maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" title="Letters, numbers, and hyphens" required /></label>
        <label className="field">Email address<input name="email" type="email" maxLength={254} required /></label>
      </>}
      {type === 'grade' && <>
        <label className="field">Subject<input name="subject" defaultValue={item?.subject} readOnly={Boolean(item)} maxLength={100} required /></label>
        <div className="field-grid">
          <label className="field">School year start<input type="number" min="1900" max="2199" name="year" defaultValue={item?.year ?? schoolYear} readOnly={Boolean(item)} required /></label>
          <label className="field">Semester<select name="semester" defaultValue={item?.semester ?? 1} disabled={Boolean(item)}><option value="1">Semester 1</option><option value="2">Semester 2</option></select>{item && <input type="hidden" name="semester" value={item.semester} />}</label>
        </div>
        <label className="field">Score (0–100)<input name="score" type="number" min="0" max="100" step="1" defaultValue={item?.score} required /></label>
      </>}
      {type === 'review' && <label className="field">Reason for review<textarea name="message" rows="4" maxLength={800} required placeholder="Tell your teacher what you’d like them to check." /></label>}
      <Notice>{error}</Notice>
      <div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose} disabled={pending}>Cancel</button>
        {type === 'remove' ? <button type="submit" className="button destructive" disabled={pending}>{pending ? 'Removing…' : 'Remove student'}</button>
          : <SubmitButton pending={pending} icon={false}>{({ teacher: 'Create teacher account', student: 'Create account', grade: 'Save grade', review: 'Join review queue', complete: 'Mark reviewed' })[type]}</SubmitButton>}</div>
    </form>
  </Modal>
}

export function Workspace({ account, onExpired, globalError }) {
  const teacher = account.role === 'teacher'
  const administrator = teacher && account.admin === true
  const [tab, setTab] = useState(administrator ? 'teachers' : teacher ? 'students' : 'grades')
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState(null)
  const [notice, setNotice] = useState('')
  const tabs = teacher ? [['students', 'Students', UsersRound], ['grades', 'Grades', BookOpen], ['queue', 'Review queue', ListOrdered]] : [['grades', 'My grades', BookOpen], ['queue', 'My reviews', ListOrdered]]
  if (administrator) tabs.unshift(['teachers', 'Teachers', Presentation])
  const teachers = useRecords(administrator && tab === 'teachers' ? '/api/admin/teachers' : null, 'teachers', revision, onExpired)
  const roster = useRecords(teacher ? '/api/students' : null, 'students', revision, onExpired)
  const student = roster.items.find((item) => item.id === selected) ?? roster.items[0]
  const grades = useRecords(tab === 'grades' ? (teacher ? student ? `/api/grades?student=${student.id}` : null : '/api/grades') : null, 'grades', revision, onExpired)
  const queue = useRecords(tab === 'queue' ? '/api/reviews' : null, 'reviews', revision, onExpired)
  const refresh = () => setRevision((value) => value + 1)
  const chooseStudent = (id) => { setSelected(id); setTab('grades'); setNotice('') }
  const onSuccess = (message) => { setAction(null); setNotice(message); refresh() }

  return <main id="content" className="site-frame workspace">
    <section className="workspace-banner"><div><p className="eyebrow">{administrator ? 'ADMINISTRATOR WORKSPACE' : teacher ? 'TEACHER WORKSPACE' : 'STUDENT WORKSPACE'}</p><h1>Welcome, {account.name}</h1><p>{administrator ? 'Manage teacher access alongside student records and grade reviews.' : teacher ? 'Manage student accounts, publish grades, and work through review requests.' : 'View your academic record and keep track of any grade review requests.'}</p></div><div className="account-chip">{administrator ? <ShieldCheck size={21} /> : <GraduationCap size={21} />}<span>{administrator ? 'Administrator access' : teacher ? 'Teacher access' : account.schoolId}</span></div></section>
    <nav className="workspace-nav" aria-label="School workspace">{tabs.map(([key, label, Icon]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => { setTab(key); setNotice('') }}><Icon size={18} />{label}</button>)}</nav>
    <section className="workspace-panel" aria-busy={tab === 'teachers' ? teachers.loading : tab === 'queue' ? queue.loading : tab === 'grades' ? grades.loading : roster.loading}>
      <Notice>{globalError}</Notice><Notice success>{notice}</Notice>
      {administrator && tab === 'teachers' && <Teachers records={teachers} onRefresh={refresh} onAdd={() => setAction({ type: 'teacher' })} />}
      {tab === 'students' && <>
        <SectionTitle title="Student roster" description="Create accounts and manage access to the portal."><button className="button primary" type="button" onClick={() => setAction({ type: 'student' })}><Plus size={18} /> Add student</button></SectionTitle>
        <Roster records={roster} search={search} onSearch={setSearch} onRemove={(item) => setAction({ type: 'remove', item })} onChoose={chooseStudent} onRefresh={refresh} />
      </>}
      {tab === 'grades' && <>
        <SectionTitle title={teacher ? 'Academic records' : 'My grades'} description={teacher ? 'Select a student to view or enter grades.' : 'Filter your grades by school year or semester.'}>{teacher && <button className="button primary" type="button" disabled={!student} onClick={() => setAction({ type: 'grade', studentId: student.id })}><Plus size={18} /> Add grade</button>}</SectionTitle>
        {teacher && <label className="field student-select">Student<select value={student?.id ?? ''} disabled={!roster.items.length} onChange={(event) => setSelected(Number(event.target.value))}>{!student && <option value="">{roster.loading ? 'Loading students…' : 'No active students'}</option>}{roster.items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.schoolId}</option>)}</select></label>}
        {teacher && <Notice>{roster.error}</Notice>}
        <Grades key={student?.id ?? 'own'} records={grades} teacher={teacher} hasStudent={Boolean(student)} onRefresh={refresh} onGradeAction={(item) => setAction({ type: teacher ? 'grade' : 'review', item, studentId: student?.id })} />
      </>}
      {tab === 'queue' && <>
        <SectionTitle title={teacher ? 'Grade review queue' : 'My grade reviews'} description={teacher ? 'Review the oldest request first, then mark it reviewed.' : 'See which of your requests are waiting and which have been reviewed.'} />
        <Queue records={queue} teacher={teacher} onChoose={chooseStudent} onComplete={(item) => setAction({ type: 'complete', item })} onRefresh={refresh} onGrades={() => setTab('grades')} />
      </>}
    </section>
    {action && (action.type !== 'teacher' || administrator) && <WorkspaceDialog action={action} onClose={() => setAction(null)} onSuccess={onSuccess} onExpired={onExpired} />}
  </main>
}
