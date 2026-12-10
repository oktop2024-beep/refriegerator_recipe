import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

export default function AuthDialog({ open, notice, onClose, onLogin }) {
  const dialog = useRef(null)
  const [mode, setMode] = useState('login') // login | signup | sent
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setError(null)
      setMode('login')
      dialog.current.showModal()
    } else dialog.current.close()
  }, [open])

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.target)
    const body = { email: form.get('email'), password: form.get('password') }
    setBusy(true)
    setError(null)
    try {
      const data = await api(`/auth/${mode}`, { method: 'POST', body })
      if (data.needsConfirmation) setMode('sent')
      else await onLogin()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const title = { login: '로그인', signup: '회원가입', sent: '메일함을 확인하세요' }[mode]

  return (
    <dialog ref={dialog} className="auth" aria-labelledby="auth-title" onClose={onClose}>
      {open && (
        <>
          <h2 id="auth-title">{title}</h2>
          {notice && <p className="notice">{notice}</p>}
          {mode === 'sent' ? (
            <>
              <p className="notice">
                보내 드린 확인 링크를 누른 뒤 로그인해 주세요. 이미 가입한 주소라면 바로 로그인하면 됩니다.
              </p>
              <div className="actions">
                <button type="button" onClick={onClose}>닫기</button>
                <button type="button" className="primary" onClick={() => setMode('login')}>로그인하기</button>
              </div>
            </>
          ) : (
            <form className="stack" onSubmit={submit}>
              <label>
                이메일
                <input name="email" type="email" required autoComplete="email" />
              </label>
              <label>
                비밀번호 (8자 이상)
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" className="primary" disabled={busy}>{busy ? '처리 중…' : title}</button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setMode(mode === 'login' ? 'signup' : 'login')
                  setError(null)
                }}
              >
                {mode === 'login' ? '계정이 없나요? 회원가입' : '이미 계정이 있나요? 로그인'}
              </button>
              <button type="button" className="link" onClick={onClose}>취소</button>
            </form>
          )}
        </>
      )}
    </dialog>
  )
}
