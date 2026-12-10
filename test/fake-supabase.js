// 테스트용 메모리 Supabase. 실제 계정을 만들지 않고 서버 흐름을 확인한다.
// 소유권 필터는 RLS 를 흉내 낸 것이며, 실제 RLS 는 DB에서 따로 검증한다.
import { randomUUID } from 'node:crypto'

export function fakeSupabase() {
  const users = new Map()
  const tables = { profiles: [], saved_recipes: [] }
  const byToken = (token) => [...users.values()].find((user) => `token-${user.id}` === token)
  const session = (user) => ({ access_token: `token-${user.id}`, refresh_token: `refresh-${user.id}` })
  const authError = (code, status = 400) => ({ data: { user: null, session: null }, error: { code, status } })

  const auth = () => {
    let current
    return {
      async signUp({ email, password }) {
        users.set(email, { id: randomUUID(), email, password })
        return { data: { session: null }, error: null }
      },
      async signInWithPassword({ email, password }) {
        const user = users.get(email)
        if (user?.password !== password) return authError('invalid_credentials')
        current = user
        return { data: { user, session: session(user) }, error: null }
      },
      async getUser(token) {
        const user = byToken(token)
        return user ? { data: { user }, error: null } : authError('bad_jwt', 401)
      },
      async refreshSession({ refresh_token }) {
        const user = byToken(refresh_token.replace('refresh-', 'token-'))
        return user ? { data: { user, session: session(user) }, error: null } : authError('refresh_token_not_found')
      },
      async updateUser({ password }) {
        current.password = password
        return { error: null }
      },
      admin: {
        async signOut() {
          return { error: null }
        },
        async deleteUser(id) {
          for (const [email, user] of users) if (user.id === id) users.delete(email)
          for (const name in tables) tables[name] = tables[name].filter((row) => row.user_id !== id)
          return { error: null }
        },
      },
    }
  }

  function query(table, userId) {
    const filters = [(row) => row.user_id === userId]
    let action = 'select'
    let payload
    let options = {}
    let single = false
    const run = () => {
      const match = (row) => filters.every((filter) => filter(row))
      if (action === 'insert') {
        if (tables[table].some((row) => match(row) && row.dedupe_key === payload.dedupe_key)) return { error: { code: '23505' } }
        tables[table].push({ id: randomUUID(), memo: null, is_favorite: false, created_at: new Date().toISOString(), ...payload })
        return { error: null }
      }
      if (action === 'upsert') {
        tables[table] = [...tables[table].filter((row) => !match(row)), payload]
        return { data: payload, error: null }
      }
      const rows = tables[table].filter(match)
      if (action === 'update') rows.forEach((row) => Object.assign(row, payload))
      if (action === 'delete') tables[table] = tables[table].filter((row) => !match(row))
      if (options.head) return { count: rows.length, error: null }
      return { data: single ? (rows[0] ?? null) : rows.toReversed(), error: null }
    }
    const builder = {
      select: (_, selectOptions) => ((options = selectOptions ?? {}), builder),
      insert: (row) => ((action = 'insert'), (payload = row), builder),
      upsert: (row) => ((action = 'upsert'), (payload = row), builder),
      update: (row) => ((action = 'update'), (payload = row), builder),
      delete: () => ((action = 'delete'), builder),
      eq: (key, value) => (filters.push((row) => row[key] === value), builder),
      order: () => builder,
      limit: () => builder,
      single: () => ((single = true), builder),
      maybeSingle: () => ((single = true), builder),
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    }
    return builder
  }

  return {
    appUrl: 'http://localhost:3000',
    users,
    anon: () => ({ auth: auth() }),
    asUser: (token) => ({ from: (table) => query(table, byToken(token)?.id) }),
    admin: () => ({ auth: auth() }),
  }
}
