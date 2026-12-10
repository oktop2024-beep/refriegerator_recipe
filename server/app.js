import express from 'express'
import { accountRoutes } from './account.js'
import { recognizeIngredients, validateImage } from './ingredients.js'
import { ApiError } from './openrouter.js'
import { recommendRecipes, validateRecipeRequest } from './recipes.js'

// IP당 분당 호출 제한 (무료 모델 한도 보호)
export function rateLimit({ limit, windowMs }) {
  const hits = new Map()
  return (req, res, next) => {
    const now = Date.now()
    const recent = (hits.get(req.ip) ?? []).filter((time) => now - time < windowMs)
    if (recent.length >= limit) return next(new ApiError(429, '요청이 너무 많아요. 1분 뒤 다시 시도해 주세요.'))
    recent.push(now)
    hits.set(req.ip, recent)
    next()
  }
}

export function createApp({ apiKey, baseUrl, fetchImpl, retryDelayMs, supabase }) {
  const app = express()
  app.disable('x-powered-by')

  // base64는 원본보다 약 33% 크므로 10MB 이미지를 받을 수 있게 14MB
  app.post(
    '/api/ingredients',
    rateLimit({ limit: 10, windowMs: 60_000 }),
    express.json({ limit: '14mb' }),
    async (req, res) => {
      const image = validateImage(req.body?.image)
      res.json({ ingredients: await recognizeIngredients(image, { apiKey, baseUrl, fetchImpl }) })
    },
  )

  app.post(
    '/api/recipes',
    rateLimit({ limit: 10, windowMs: 60_000 }),
    express.json({ limit: '50kb' }),
    async (req, res) => {
      const request = validateRecipeRequest(req.body)
      res.json(await recommendRecipes(request, { apiKey, baseUrl, fetchImpl, retryDelayMs }))
    },
  )

  app.use('/api', accountRoutes({ supabase, authLimit: rateLimit({ limit: 10, windowMs: 60_000 }) }))

  app.use('/api', (req, res) => res.status(404).json({ error: '없는 API입니다.' }))

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    if (error.type === 'entity.too.large') return res.status(413).json({ error: '요청이 너무 커요.' })
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: '잘못된 요청입니다.' })
    // 요청 본문(이미지)은 로그에 남기지 않는다.
    console.error('서버 오류:', error.message)
    res.status(500).json({ error: '서버 오류가 발생했어요.' })
  })

  return app
}
