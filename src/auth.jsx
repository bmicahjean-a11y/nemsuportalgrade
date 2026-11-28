import React, { useState } from 'react'
import { acceptInvite, getUser, login as identityLogin, logout as identityLogout, requestPasswordRecovery, signup, updateUser } from '@netlify/identity'
import { ArrowLeft, BookOpen, GraduationCap, IdCard, ListOrdered, LockKeyhole, Mail, Presentation, ShieldCheck } from 'lucide-react'
import { api, Notice, PasswordField, SubmitButton, useSubmission } from './ui.jsx'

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

async function signInAdministrator(email, password) {
  const credentials = { role: 'teacher', administrator: true, identifier: email, password }
  try {
    return await api('/api/login', credentials)
  } catch (signInError) {
    if (signInError.status !== 401) throw signInError
    try {
      await api('/api/admin/setup', { email, password })
    } catch (setupError) {
      if (setupError.status === 404) throw signInError
      throw setupError
    }
    return api('/api/login', credentials)
  }
}

export function BasicAccountPage({ account, error }) {
  return <main className="site-frame landing" id="content">
    <Welcome />
    <section className="sign-in">
      <div className="auth-inner auth-heading">
        <div className="auth-mark"><Mail size={22} strokeWidth={1.65} /></div>
        <p className="eyebrow">ACCOUNT ACCESS</p>
        <h2>Basic account</h2>
        <Notice success>Signed in as {account.email}.</Notice>
        <p>This account does not give you access to grades or staff tools. If the school links your account, sign out and use Student sign-in with your school ID.</p>
        <Notice>{error}</Notice>
      </div>
    </section>
  </main>
}

export function AuthPage({ callback, onFinished, onSignedIn, onBasicSignIn, startupError, loading }) {
  const [role, setRole] = useState('student')
  const [mode, setMode] = useState('login')
  const [note, setNote] = useState('')
  const { pending, error, setError, run } = useSubmission()
  const administrator = role === 'admin'
  const teacher = role === 'teacher' || administrator
  const basic = role === 'basic'
  const byEmail = basic || teacher
  const newPassword = callback?.type === 'recovery' || callback?.type === 'invite'
  const recover = mode === 'recovery' && !newPassword
  const register = mode === 'signup' && !newPassword

  function switchMode(next) { setMode(next); setError(''); setNote('') }
  function switchRole(next, nextMode = 'login') { setRole(next); switchMode(nextMode) }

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
      } else if (basic) {
        const email = input.get('identifier').trim().toLowerCase()
        const password = input.get('password')
        if (register) {
          try {
            const created = await signup(email, password)
            if (created.confirmedAt) {
              const user = await getUser()
              if (user?.id === created.id) return onBasicSignIn(user)
            }
          } catch (failure) {
            if (failure.status === 403) throw new Error('Public signup isn’t enabled on this site.')
            if (failure.status === 429) throw new Error('Too many attempts. Try again in a few minutes.')
            if ([400, 422].includes(failure.status)) {
              throw new Error('Check your email and password. If you already have an account, sign in or reset your password.')
            }
            if (failure.status !== 409) throw new Error('The account could not be created right now. Try again in a few minutes.')
          }
          switchMode('login')
          setNote('If you’re new, check your inbox for a confirmation link. If you already have an account, sign in.')
        } else {
          try { onBasicSignIn(await identityLogin(email, password)) } catch (failure) {
            if (failure.status === 429) throw new Error('Too many attempts. Try again in a few minutes.')
            throw new Error('Unable to sign in. Check your email and password and make sure you confirmed your email.')
          }
        }
      } else {
        const identifier = input.get('identifier')
        const password = input.get('password')
        const result = administrator ? await signInAdministrator(identifier, password) : await api('/api/login', { role, identifier, password })
        onSignedIn(result.account)
      }
    })
  }

  return <main className="site-frame landing" id="content">
    <Welcome />
    <section className="sign-in" aria-busy={loading}>
      <div className="auth-inner">
        <div className="auth-heading">
          <div className="auth-mark">{administrator && !recover && !newPassword ? <ShieldCheck size={22} strokeWidth={1.65} /> : <LockKeyhole size={22} strokeWidth={1.65} />}</div>
          <p className="eyebrow">ACCOUNT ACCESS</p>
          <h2>{newPassword ? 'Set your password' : recover ? 'Reset your password' : register ? 'Create a basic account' : basic ? 'Basic account sign-in' : administrator ? 'Administrator sign-in' : 'Welcome back'}</h2>
          <p>{newPassword ? 'Choose a password for your school portal account.' : recover ? 'Enter the email linked to your account and we’ll send you a reset link.' : basic ? 'Use your email to access a basic account. Grades and staff tools require separate school access.' : administrator ? 'Sign in to manage teacher accounts. For first-time setup, use the administrator email and password configured for this portal.' : 'Sign in to your school portal to get started.'}</p>
        </div>

        {!newPassword && !recover && !administrator && !basic && <div className="role-switch" role="group" aria-label="Sign-in role">
          <button type="button" aria-pressed={!teacher} onClick={() => switchRole('student')} disabled={pending}><GraduationCap size={19} /> Student</button>
          <button type="button" aria-pressed={teacher} onClick={() => switchRole('teacher')} disabled={pending}><Presentation size={18} /> Teacher</button>
        </div>}

        <form key={`${role}-${mode}-${newPassword}`} className="auth-form" onSubmit={submit}>
          {recover && <label className="field" htmlFor="email">Account email<div className="field-icon"><Mail size={18} /><input name="email" id="email" type="email" placeholder="Enter your registered email" maxLength={254} autoComplete="email" required /></div></label>}
          {!recover && <>
            {!newPassword && <label className="field" htmlFor="identifier">{administrator ? 'Administrator email' : byEmail ? 'Account email' : 'School ID'}<div className="field-icon">
              {byEmail ? <Mail size={18} /> : <IdCard size={18} />}
              <input name="identifier" id="identifier" type={byEmail ? 'email' : 'text'} placeholder={byEmail ? 'Enter your account email' : 'Enter your school ID'} autoComplete={register ? 'email' : 'username'} maxLength={byEmail ? 254 : 40} autoCapitalize="none" spellCheck="false" required />
            </div></label>}
            <div className="field"><div className="label-row"><label htmlFor="password">{newPassword ? 'New password' : 'Password'}</label>
              {!newPassword && !register && <button type="button" className="text-button" disabled={pending} onClick={() => switchMode('recovery')}>Forgot password?</button>}</div><PasswordField id="password" newPassword={newPassword || register} /></div>
            {newPassword && <label className="field" htmlFor="confirm">Confirm password<input type="password" id="confirm" name="confirm" minLength={8} maxLength={256} autoComplete="new-password" required /></label>}
          </>}
          <Notice>{error || startupError}</Notice>
          <Notice success>{note}</Notice>
          <SubmitButton pending={pending || loading}>{newPassword ? 'Save password' : recover ? 'Send reset link' : register ? 'Create account' : basic ? 'Sign in' : administrator ? 'Sign in as administrator' : teacher ? 'Sign in as teacher' : 'Sign in as student'}</SubmitButton>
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
          : administrator ? <button type="button" className="text-button back-link" disabled={pending} onClick={() => switchRole('teacher')}><ArrowLeft size={16} /> Back to student and teacher sign-in</button>
            : basic ? <div className="auth-alternatives">
              <button type="button" className="text-button" disabled={pending} onClick={() => switchMode(register ? 'login' : 'signup')}>{register ? 'Already have an account? Sign in' : 'Create a basic account'}</button>
              <button type="button" className="text-button" disabled={pending} onClick={() => switchRole('student')}><ArrowLeft size={16} /> Back to school sign-in</button>
            </div> : <div className="auth-alternatives">
              <div className="auth-hint"><span className="info-symbol" aria-hidden="true">i</span><span>{teacher ? 'The school administrator creates or invites teacher accounts.' : 'New student? Your teacher creates your portal account.'}</span></div>
              <button type="button" className="text-button" disabled={pending} onClick={() => switchRole('basic', 'signup')}>Create a basic account</button>
              <button type="button" className="text-button" disabled={pending} onClick={() => switchRole('basic')}>Basic account sign-in</button>
              <button type="button" className="text-button admin-sign-in" disabled={pending} onClick={() => switchRole('admin')}><ShieldCheck size={16} aria-hidden="true" /> Administrator sign-in</button>
            </div>}
      </div>
    </section>
  </main>
}
