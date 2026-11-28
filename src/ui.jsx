import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, BadgeCheck, CircleHelp, Eye, EyeOff, LockKeyhole, LogOut, X } from 'lucide-react'

export async function api(path, body) {
  const response = await fetch(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    const error = new Error(data.error || 'The portal is temporarily unavailable. Please try again.')
    error.status = response.status
    throw error
  }
  return data
}

export const semesterLabel = (semester) => `Semester ${semester}`
export const yearLabel = (year) => `${year}–${year + 1}`
export const dateLabel = (date) => new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export function Header({ account, onSignOut, signingOut }) {
  return <header className="site-header">
    <div className="site-frame header-inner">
      <div className="brand">
        <img src="/crest.svg" width="48" height="48" alt="" />
        <div><strong>NEMSU Portal Grade</strong><span>Student &amp; Teacher Access</span></div>
      </div>
      {account ? <button type="button" className="text-button header-action" onClick={onSignOut} disabled={signingOut}><LogOut size={16} /> {signingOut ? 'Signing out…' : 'Sign out'}</button>
        : <span className="secure-label"><BadgeCheck size={17} /> Secure school access</span>}
    </div>
  </header>
}

export function Footer({ onHelp }) {
  return <footer className="site-frame site-footer">
    <span>NEMSU Portal Grade</span>
    <button type="button" className="text-button" onClick={onHelp}><CircleHelp size={16} /> Need help?</button>
  </footer>
}

export function Notice({ children, success = false }) {
  return children ? <div className={`notice${success ? ' success' : ''}`} role={success ? 'status' : 'alert'}>{children}</div> : null
}

export function PasswordField({ id, newPassword = false, describedBy }) {
  const [visible, setVisible] = useState(false)
  return <div className="field-icon"><LockKeyhole size={18} aria-hidden="true" /><input name="password" id={id} type={visible ? 'text' : 'password'}
    placeholder={newPassword ? 'Create a new password' : 'Enter your password'} required autoComplete={newPassword ? 'new-password' : 'current-password'}
    minLength={newPassword ? 8 : undefined} maxLength={256} aria-describedby={describedBy} />
    <button type="button" className="icon-button password-toggle" aria-label={visible ? 'Hide password' : 'Show password'} aria-controls={id} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
  </div>
}

export function SubmitButton({ pending, children, icon = true }) {
  return <button type="submit" className="button primary" disabled={pending}>{pending ? 'Please wait…' : children}{icon && <ArrowRight size={17} />}</button>
}

export function Modal({ title, description, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose() }}>
    <div className="dialog-content">
      <div className="dialog-head"><div><h2 id="dialog-title">{title}</h2>{description && <p>{description}</p>}</div><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>
      {children}
    </div>
  </dialog>
}

export function useSubmission() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function run(task) {
    setError('')
    setPending(true)
    try { await task() } catch (failure) { setError(failure.message || 'Something went wrong. Please try again.') }
    finally { setPending(false) }
  }
  return { pending, error, setError, run }
}
