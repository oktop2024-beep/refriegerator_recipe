import { useState } from 'react'
import { api } from '../api.js'
import { DIETS } from '../diets.js'

export default function ProfileView({ user, profile, onSaved, onDeleted }) {
  const [nickname, setNickname] = useState(profile.nickname ?? '')
  const [allergies, setAllergies] = useState(profile.allergies.join(', '))
  const [dietTags, setDietTags] = useState(profile.diet_tags)
  const [servings, setServings] = useState(profile.default_servings)
  const [messages, setMessages] = useState({}) // { profile, password, remove }
  const [busy, setBusy] = useState(false)

  async function run(section, action, done) {
    setBusy(true)
    setMessages({})
    try {
      await action()
      if (done) setMessages({ [section]: { text: done } })
    } catch (failure) {
      setMessages({ [section]: { text: failure.message, error: true } })
    } finally {
      setBusy(false)
    }
  }

  const message = (section) =>
    messages[section] && (
      <p className={messages[section].error ? 'error' : 'notice'} role="status">{messages[section].text}</p>
    )

  const saveProfile = (event) => {
    event.preventDefault()
    run(
      'profile',
      async () => {
        const body = {
          nickname,
          allergies: allergies.split(/[,，]/).map((item) => item.trim()).filter(Boolean),
          diet_tags: dietTags,
          default_servings: servings,
        }
        const data = await api('/profile', { method: 'PUT', body })
        onSaved(data.profile)
      },
      '저장했어요. 레시피 추천 조건에 반영됩니다.',
    )
  }

  const changePassword = (event) => {
    event.preventDefault()
    const form = event.target
    const body = { currentPassword: form.current.value, newPassword: form.next.value }
    run(
      'password',
      async () => {
        await api('/auth/password', { method: 'PUT', body })
        form.reset()
      },
      '비밀번호를 바꿨어요.',
    )
  }

  const removeAccount = (event) => {
    event.preventDefault()
    const password = event.target.password.value
    if (!window.confirm('계정과 저장한 레시피가 모두 삭제되며 되돌릴 수 없어요. 삭제할까요?')) return
    run('remove', async () => {
      await api('/account', { method: 'DELETE', body: { password } })
      onDeleted()
    })
  }

  return (
    <main className="narrow">
      <form className="card stack" onSubmit={saveProfile}>
        <h2>내 프로필</h2>
        <p className="notice">{user.email}</p>
        <label>
          닉네임 (2~20자)
          <input value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} />
        </label>
        <label>
          알레르기·제외 재료 (쉼표로 구분)
          <input value={allergies} maxLength={200} onChange={(event) => setAllergies(event.target.value)} />
        </label>
        <fieldset>
          <legend>식단 선호</legend>
          {DIETS.map((diet) => (
            <label key={diet} className="check">
              <input
                type="checkbox"
                checked={dietTags.includes(diet)}
                onChange={(event) =>
                  setDietTags(event.target.checked ? [...dietTags, diet] : dietTags.filter((item) => item !== diet))
                }
              />
              {diet}
            </label>
          ))}
        </fieldset>
        <label>
          기본 인원수
          <select value={servings} onChange={(event) => setServings(Number(event.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>{n}명</option>
            ))}
          </select>
        </label>
        {message('profile')}
        <button type="submit" className="primary" disabled={busy}>저장</button>
        <p className="notice">AI 추천이므로 알레르기 재료는 직접 확인해 주세요.</p>
      </form>

      <form className="card stack" onSubmit={changePassword}>
        <h2>비밀번호 변경</h2>
        <label>
          현재 비밀번호
          <input name="current" type="password" required minLength={8} autoComplete="current-password" />
        </label>
        <label>
          새 비밀번호 (8자 이상)
          <input name="next" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
        </label>
        {message('password')}
        <button type="submit" disabled={busy}>변경</button>
      </form>

      <form className="card stack" onSubmit={removeAccount}>
        <h2>계정 삭제</h2>
        <label>
          확인을 위해 비밀번호 입력
          <input name="password" type="password" required minLength={8} autoComplete="current-password" />
        </label>
        {message('remove')}
        <button type="submit" className="danger" disabled={busy}>계정 삭제</button>
      </form>
    </main>
  )
}
