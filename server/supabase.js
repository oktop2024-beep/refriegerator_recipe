import { createClient } from '@supabase/supabase-js'

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }

// 요청마다 새 클라이언트를 만들어 사용자 세션이 섞이지 않게 한다.
export function createSupabase(env) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publishable, SUPABASE_SERVICE_ROLE_KEY: secret } = env
  if (!url || !publishable || !secret) return null
  return {
    appUrl: env.APP_URL || `http://localhost:${env.PORT || 3000}`,
    // 가입·로그인용 (사용자 토큰 없음)
    anon: () => createClient(url, publishable, { auth }),
    // 사용자 데이터 접근용: RLS가 적용된다.
    asUser: (token) => createClient(url, publishable, { auth, global: { headers: { Authorization: `Bearer ${token}` } } }),
    // RLS를 우회한다. 계정 삭제에만 사용.
    admin: () => createClient(url, secret, { auth }),
  }
}
