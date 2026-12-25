import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vite'

/**
 * Local-dev mount for the Vercel serverless chat endpoint (api/chat.js),
 * so `npm run dev` can test AI chat without `vercel dev`.
 * GEMINI_API_KEY is read server-side from .env.local / the shell env and
 * is never exposed to the client bundle (only VITE_* vars are).
 */
function chatApiDevPlugin(): Plugin {
  return {
    name: 'meraki-chat-api-dev',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        const url = (req.url ?? '').split('?')[0]
        const route =
          url === '/chat' ? './api/chat.js' : url === '/tts' ? './api/tts.js' : null
        if (!route || req.method !== 'POST') {
          next()
          return
        }
        void (async () => {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          let body: unknown = {}
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
          } catch {
            body = {}
          }
          // Vite bundles this config to a temp dir, so resolve via cwd.
          const fileUrl = pathToFileURL(join(process.cwd(), route)).href
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mod = (await import(fileUrl as any)) as {
            handleChatRequest?: (
              body: unknown,
              authHeader?: string,
            ) => Promise<{ status: number; json: unknown }>
            handleTtsRequest?: (
              body: unknown,
              authHeader?: string,
            ) => Promise<{ status: number; contentType: string; body: Buffer | string }>
          }
          if (mod.handleTtsRequest) {
            const { status, contentType, body: payload } = await mod.handleTtsRequest(
              body,
              req.headers.authorization,
            )
            res.statusCode = status
            res.setHeader('Content-Type', contentType)
            res.end(payload)
            return
          }
          const { status, json } = await mod.handleChatRequest!(body, req.headers.authorization)
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(json))
        })().catch((error) => {
          console.error('[chat dev] failed', error)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Local chat endpoint failed. See terminal.' }))
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (!process.env.GEMINI_API_KEY && env.GEMINI_API_KEY) {
    process.env.GEMINI_API_KEY = env.GEMINI_API_KEY
  }
  if (!process.env.GEMINI_MODEL && env.GEMINI_MODEL) {
    process.env.GEMINI_MODEL = env.GEMINI_MODEL
  }
  if (!process.env.GEMINI_TTS_MODEL && env.GEMINI_TTS_MODEL) {
    process.env.GEMINI_TTS_MODEL = env.GEMINI_TTS_MODEL
  }
  if (!process.env.GEMINI_TTS_VOICE && env.GEMINI_TTS_VOICE) {
    process.env.GEMINI_TTS_VOICE = env.GEMINI_TTS_VOICE
  }
  return {
    base: './',
    plugins: [react(), tailwindcss(), chatApiDevPlugin()],
  }
})
