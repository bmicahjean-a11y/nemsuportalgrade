import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { handleAuthCallback, logout as identityLogout } from '@netlify/identity'
import '@fontsource-variable/manrope'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/fraunces/wght-italic.css'
import { AuthPage } from './auth.jsx'
import { api, Footer, Header, Modal } from './ui.jsx'
import { Workspace } from './workspace.jsx'
import './styles.css'

function App() {
  const [account, setAccount] = useState(null)
  const [callback, setCallback] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    async function initialize() {
      try {
        const result = await handleAuthCallback()
        if (result?.type === 'recovery' || result?.type === 'invite') {
          setCallback({ type: result.type, token: result.token })
          return
        }
        setAccount((await api('/api/me')).account)
      } catch {
        setError('The portal or the email link could not be loaded. Please try again.')
      } finally {
        setLoading(false)
      }
    }
    initialize()
  }, [])

  const expire = useCallback(() => { setAccount(null); setError('Your session ended. Sign in to continue.') }, [])
  async function signOut() {
    setSigningOut(true)
    setError('')
    try {
      await api('/api/logout', {})
      await identityLogout().catch(() => {})
      setAccount(null)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSigningOut(false)
    }
  }

  return <>
    <a href="#content" className="skip-link">Skip to content</a>
    <Header account={account} onSignOut={signOut} signingOut={signingOut} />
    {account && !callback ? <Workspace account={account} onExpired={expire} globalError={error} /> : <AuthPage callback={callback} startupError={error} loading={loading}
      onFinished={() => { setCallback(null); setAccount(null); setError('') }} onSignedIn={(user) => { setError(''); setAccount(user) }} />}
    <Footer onHelp={() => setHelp(true)} />
    {help && <Modal title="Portal help" description="Find the right person to get back into your account." onClose={() => setHelp(false)}>
      <div className="help-list"><div><h3>Students</h3><p>Ask your teacher to confirm your school ID and the email linked to your account. Use Forgot password to set or reset your password.</p></div><div><h3>Teachers</h3><p>Contact your school administrator if you haven’t received an invitation or your school email isn’t recognized.</p></div></div>
      <button className="button secondary" type="button" onClick={() => setHelp(false)}>Close</button>
    </Modal>}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
