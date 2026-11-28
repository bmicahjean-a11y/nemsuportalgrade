import React, { useState } from 'react'
import { acceptInvite, logout as identityLogout, requestPasswordRecovery, updateUser } from '@netlify/identity'
import { ArrowLeft, BookOpen, Eye, EyeOff, GraduationCap, IdCard, ListOrdered, LockKeyhole, Mail, Presentation } from 'lucide-react'
import { api, Notice, SubmitButton, useSubmission } from './ui.jsx'

function Welcome() {
  return <section className="welcome" aria-label="About NEMSU Portal Grade">
    <div className="welcome-copy">
      <span className="welcome-label"><span /> NEMSU PORTAL GRADE</span>
      <h1>Your school.<br /><em>In one place.</em></h1>
      <p>Find your grades, manage student records, and follow grade reviews from start to finish.</p>
    </div>
    <img className="campus" src="/campus.svg" alt="" fetchPriority="high" />
    <div className="welcome-meta"><span><BookOpen size={17} /> Academic records</span><span><ListOrdered size={17} /> Grade review queue</span></div>
  </section>
}

function PasswordField({ newPassword = false }) {
  const [visible, setVisible] = useState(false)
  return <div className="field-icon"><LockKeyhole size={18} /><input name="password" id="password" type={visible ? 'text' : 'password'}
    placeholder={newPassword ? 'Create a new password' : 'Enter your password'} required autoComplete={newPassword ? 'new-password' : 'current-password'}
    minLength={newPassword ? 8 : undefined} maxLength={256} />
    <button type="button" className="icon-button password-toggle" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
  </div>
}

export function AuthPage({ callback, onFinished, onSignedIn, startupError, loading }) {
  const [role, setRole] = useState('student')
  const [mode, setMode] = useState('login')
  const [note, setNote] = useState('')
  const { pending, error, setError, run } = useSubmission()
  const teacher = role === 'teacher'
  const newPassword = callback?.type === 'recovery' || callback?.type === 'invite'
  const recover = mode === 'recovery' && !newPassword

  function switchMode(next) { setMode(next); setError(''); setNote('') }
  function switchRole(next) { setRole(next); setError(''); setNote('') }

  async function submit(event) {
    event.preventDefault()
    const input = new FormData(event.currentTarget)
    await run(async () => {
      setNote('')
      if (newPassword) {
        if (input.get('password') !== input.get('confirm')) throw new Error('The passwords don’t match.')
        if (callback.type === 'invite') await acceptInvite(callback.token, input.get('password'))
        else await updateUser({ password: input.get('password') })
        await identityLogout().catch(() => {})
        await api('/api/logout', {}).catch(() => {})
        onFinished()
        setMode('login')
        setRole(callback.type === 'invite' ? 'teacher' : role)
        setNote('Your password is set. Sign in to continue.')
      } else if (recover) {
        const email = input.get('email').trim().toLowerCase()
        try { await requestPasswordRecovery(email) } catch (failure) {
          if (![400, 404, 422].includes(failure.status)) throw new Error('The reset request couldn’t be sent. Please try again in a few minutes.')
        }
        switchMode('login')
        setNote('If there’s an account for that email, check your inbox for a password link.')
      } else {
        const result = await api('/api/login', { role, identifier: input.get('identifier'), password: input.get('password') })
        onSignedIn(result.account)
      }
    })
  }

  return <main className="site-frame landing" id="content">
    <Welcome />
    <section className="sign-in" aria-busy={loading}>
      <div className="auth-inner">
        <div className="auth-heading">
          <div className="auth-mark"><LockKeyhole size={22} strokeWidth={1.65} /></div>
          <p className="eyebrow">ACCOUNT ACCESS</p>
          <h2>{newPassword ? 'Set your password' : recover ? 'Reset your password' : 'Welcome back'}</h2>
          <p>{newPassword ? 'Choose a password for your school portal account.' : recover ? 'Enter the email linked to your account and we’ll send you a reset link.' : 'Sign in to your school portal to get started.'}</p>
        </div>

        {!newPassword && !recover && <div className="role-switch" role="group" aria-label="Sign-in role">
          <button type="button" aria-pressed={!teacher} onClick={() => switchRole('student')} disabled={pending}><GraduationCap size={19} /> Student</button>
          <button type="button" aria-pressed={teacher} onClick={() => switchRole('teacher')} disabled={pending}><Presentation size={18} /> Teacher</button>
        </div>}

        <form key={`${role}-${mode}-${newPassword}`} className="auth-form" onSubmit={submit}>
          {recover && <label className="field" htmlFor="email">Account email<div className="field-icon"><Mail size={18} /><input name="email" id="email" type="email" placeholder="Enter your registered email" maxLength={254} autoComplete="email" required /></div></label>}
          {!recover && <>
            {!newPassword && <label className="field" htmlFor="identifier">{teacher ? 'School email' : 'School ID'}<div className="field-icon">
              {teacher ? <Mail size={18} /> : <IdCard size={18} />}
              <input name="identifier" id="identifier" type={teacher ? 'email' : 'text'} placeholder={teacher ? 'Enter your school email' : 'Enter your school ID'} autoComplete="username" maxLength={teacher ? 254 : 40} autoCapitalize="none" spellCheck="false" required />
            </div></label>}
            <div className="field"><div className="label-row"><label htmlFor="password">{newPassword ? 'New password' : 'Password'}</label>
              {!newPassword && <button type="button" className="text-button" disabled={pending} onClick={() => switchMode('recovery')}>Forgot password?</button>}</div><PasswordField newPassword={newPassword} /></div>
            {newPassword && <label className="field" htmlFor="confirm">Confirm password<input type="password" id="confirm" name="confirm" minLength={8} maxLength={256} autoComplete="new-password" required /></label>}
          </>}
          <Notice>{error || startupError}</Notice>
          <Notice success>{note}</Notice>
          <SubmitButton pending={pending || loading}>{newPassword ? 'Save password' : recover ? 'Send reset link' : teacher ? 'Sign in as teacher' : 'Sign in as student'}</SubmitButton>
        </form>
        {recover || newPassword ? <button type="button" className="text-button back-link" disabled={pending} onClick={() => {
          if (newPassword) run(async () => {
            await identityLogout().catch(() => {})
            await api('/api/logout', {}).catch(() => {})
            onFinished()
            switchMode('login')
          })
          else switchMode('login')
        }}><ArrowLeft size={16} /> Back to sign in</button>
          : <div className="auth-hint"><span className="info-symbol" aria-hidden="true">i</span><span>{teacher ? 'Teacher accounts are invited by the school administrator.' : 'New student? Your teacher creates your portal account.'}</span></div>}
      </div>
    </section>
  </main>
}
