/**
 * Vercel serverless text-to-speech for Meraki AI chat replies.
 *
 * POST /api/tts  { text: string }
 * -> 200 audio/wav (Gemini TTS, mature male voice "Charon" by default)
 *
 * Uses the same server-only GEMINI_API_KEY as api/chat.js — never exposed
 * to the browser bundle. Gemini returns raw PCM (L16, 24 kHz mono); this
 * endpoint wraps it in a WAV container so phones/tablets play it directly
 * (Safari does not reliably play raw PCM or WebM from a blob URL).
 *
 * Env (all optional except the key):
 *   GEMINI_API_KEY      required (same key as /api/chat)
 *   GEMINI_TTS_MODEL    default "gemini-2.5-flash-preview-tts"
 *   GEMINI_TTS_VOICE    default "Charon" (deep, mature male)
 *                       other male voices: Fenrir, Orus, Puck
 *
 * Auth mirrors api/chat.js: a Firebase ID token is verified when sent and
 * Firebase Admin is configured; local-mode sends none.
 *
 * In local dev, vite.config.ts mounts handleTtsRequest() at /api/tts.
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const MAX_CHARS = 1200

// TTS model names / voice names also rotate over time. Try combinations
// in order until Google accepts one; mature male voices first.
function ttsAttempts() {
  const models = [
    process.env.GEMINI_TTS_MODEL,
    'gemini-3.1-flash-tts-preview',
    'gemini-2.5-flash-preview-tts',
  ].filter(Boolean)
  const voices = [
    process.env.GEMINI_TTS_VOICE,
    'Charon',
    'Puck',
    'Fenrir',
    'Orus',
  ].filter(Boolean)
  // Interleave: try each MODEL with the primary voice first (a quota or
  // outage on one model should fall through to another model immediately),
  // then alternate voices on the earlier models.
  const uniqModels = [...new Set(models)]
  const uniqVoices = [...new Set(voices)]
  const attempts = []
  for (const voice of uniqVoices) {
    for (const model of uniqModels) {
      attempts.push({ model, voice })
      if (attempts.length >= 6) return attempts
    }
  }
  return attempts
}

/** Last model+voice combo that produced audio — tried first next time. */
let preferredAttempt = null

function googleErrorDetail(status, text) {
  try {
    return JSON.parse(text)?.error?.message || text.slice(0, 300)
  } catch {
    return `HTTP ${status}: ${text.slice(0, 300)}`
  }
}

/** WAV header; pass a pcmLength of null for streaming (unknown length). */
export function wavHeader(sampleRate = 24000, pcmLength = null) {
  const channels = 1
  const bitsPerSample = 16
  const blockAlign = (channels * bitsPerSample) / 8
  const byteRate = sampleRate * blockAlign
  const buffer = Buffer.alloc(44)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(pcmLength == null ? 0xffffffff : 36 + pcmLength, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16) // fmt chunk size
  buffer.writeUInt16LE(1, 20) // PCM format
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(byteRate, 28)
  buffer.writeUInt16LE(blockAlign, 32)
  buffer.writeUInt16LE(bitsPerSample, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(pcmLength == null ? 0xffffffff : pcmLength, 40)
  return buffer
}

/** Wrap raw little-endian 16-bit PCM in a WAV container. */
export function pcmToWav(pcm, sampleRate = 24000) {
  return Buffer.concat([wavHeader(sampleRate, pcm.length), pcm])
}

async function verifyToken(token) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) return true
  if (getApps().length === 0) {
    const parsed = JSON.parse(raw)
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
    }
    initializeApp({ credential: cert(parsed) })
  }
  await getAuth().verifyIdToken(token)
  return true
}

/**
 * Pure request handler shared by Vercel and the Vite dev middleware.
 * @returns {Promise<{status:number, contentType:string, body:Buffer|string}>}
 */
export async function handleTtsRequest(body, authHeader) {
  const json = (status, payload) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(payload),
  })

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return json(503, {
      error:
        'Voice is not configured yet. Add GEMINI_API_KEY on the server (Vercel env vars, or .env.local for local dev), then redeploy.',
    })
  }

  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) return json(400, { error: 'No text to speak.' })

  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : null
  if (token) {
    try {
      await verifyToken(token)
    } catch {
      return json(401, { error: 'Your sign-in expired. Sign in again and retry.' })
    }
  }

  let lastStatus = 502
  const attempts = [
    ...(preferredAttempt ? [preferredAttempt] : []),
    ...ttsAttempts().filter(
      (attempt) =>
        !preferredAttempt ||
        attempt.model !== preferredAttempt.model ||
        attempt.voice !== preferredAttempt.voice,
    ),
  ]
  for (const { model, voice } of attempts) {
    const startedAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let response
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: text.slice(0, MAX_CHARS) }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
            },
          }),
          signal: controller.signal,
        },
      )
    } catch (error) {
      clearTimeout(timer)
      if (error?.name === 'AbortError') {
        console.error(`[tts] Gemini ${model}/${voice} timed out — trying next`)
        lastStatus = 504
        continue
      }
      console.error('[tts] Gemini fetch failed', error)
      return json(502, { error: 'Could not reach the voice service.' })
    }
    clearTimeout(timer)

    if (!response.ok) {
      const detail = googleErrorDetail(
        response.status,
        await response.text().catch(() => ''),
      )
      console.error(`[tts] Gemini ${model}/${voice} ${response.status}: ${detail}`)
      lastStatus = response.status
      // A bad key will fail every combination — stop early.
      if (/api key not valid|api_key_invalid/i.test(detail)) break
      // 404 = model gone, 400 = model/voice rejected, 429 = quota on this
      // model: try the next combo (another model may have its own quota).
      if (response.status === 404 || response.status === 400 || response.status === 429) continue
      return json(502, { error: `Voice service error (${response.status}).` })
    }

    try {
      const data = await response.json()
      const part = (data?.candidates?.[0]?.content?.parts ?? []).find(
        (candidate) => candidate?.inlineData?.data,
      )
      if (!part) throw new Error('No audio in Gemini response')
      const mime = part.inlineData.mimeType || 'audio/L16;rate=24000'
      const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000) || 24000
      const pcm = Buffer.from(part.inlineData.data, 'base64')
      preferredAttempt = { model, voice }
      console.log(`[tts] model=${model} voice=${voice} ok in ${Date.now() - startedAt}ms`)
      return { status: 200, contentType: 'audio/wav', body: pcmToWav(pcm, rate) }
    } catch (error) {
      console.error('[tts] bad Gemini response', error)
      return json(502, { error: 'The voice service gave an unreadable reply.' })
    }
  }

  return json(502, {
    error: `Voice service error (${lastStatus}). The voice model may be unavailable for this API key — check GEMINI_TTS_MODEL in server settings.`,
  })
}

function writeJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

/**
 * Streaming variant: relays Gemini's SSE audio chunks to the client as a
 * WAV stream (header first, then raw PCM) so playback can start on the
 * first chunk instead of waiting for the whole utterance to synthesize.
 * Headers are only sent once the first audio chunk exists, so model/quota
 * failures can still fall through to the next model+voice combination.
 */
export async function streamTtsRequest(body, authHeader, res) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    writeJson(res, 503, {
      error:
        'Voice is not configured yet. Add GEMINI_API_KEY on the server (Vercel env vars, or .env.local for local dev), then redeploy.',
    })
    return
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) {
    writeJson(res, 400, { error: 'No text to speak.' })
    return
  }
  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : null
  if (token) {
    try {
      await verifyToken(token)
    } catch {
      writeJson(res, 401, { error: 'Your sign-in expired. Sign in again and retry.' })
      return
    }
  }

  const attempts = [
    ...(preferredAttempt ? [preferredAttempt] : []),
    ...ttsAttempts().filter(
      (attempt) =>
        !preferredAttempt ||
        attempt.model !== preferredAttempt.model ||
        attempt.voice !== preferredAttempt.voice,
    ),
  ]
  let lastStatus = 502

  for (const { model, voice } of attempts) {
    const startedAt = Date.now()
    // Bound the wait for the FIRST audio chunk: a hung/overloaded model
    // must not stall speech for 30s+. Cleared once audio starts flowing.
    const controller = new AbortController()
    const firstChunkTimer = setTimeout(() => controller.abort(), 6000)
    let response
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: text.slice(0, MAX_CHARS) }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
            },
          }),
        },
      )
    } catch (error) {
      clearTimeout(firstChunkTimer)
      if (error?.name === 'AbortError') {
        console.error(`[tts-stream] Gemini ${model}/${voice} timed out waiting for first chunk — trying next`)
        lastStatus = 504
        continue
      }
      console.error('[tts-stream] fetch failed', error)
      writeJson(res, 502, { error: 'Could not reach the voice service.' })
      return
    }

    if (!response.ok) {
      clearTimeout(firstChunkTimer)
      const detail = googleErrorDetail(
        response.status,
        await response.text().catch(() => ''),
      )
      console.error(`[tts-stream] Gemini ${model}/${voice} ${response.status}: ${detail}`)
      lastStatus = response.status
      if (/api key not valid|api_key_invalid/i.test(detail)) break
      if (response.status === 404 || response.status === 400 || response.status === 429) {
        continue
      }
      writeJson(res, 502, { error: `Voice service error (${response.status}).` })
      return
    }

    // Relay SSE audio chunks; send WAV headers on the first chunk.
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let sseBuffer = ''
    let headersSent = false
    let sawAudio = false
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        sseBuffer += decoder.decode(value, { stream: true })
        let newline
        while ((newline = sseBuffer.indexOf('\n')) >= 0) {
          const line = sseBuffer.slice(0, newline).trim()
          sseBuffer = sseBuffer.slice(newline + 1)
          if (!line.startsWith('data:')) continue
          const payload = line.slice(5).trim()
          if (!payload || payload === '[DONE]') continue
          let part
          try {
            const data = JSON.parse(payload)
            part = (data?.candidates?.[0]?.content?.parts ?? []).find(
              (candidate) => candidate?.inlineData?.data,
            )
          } catch {
            continue
          }
          if (!part) continue
          const mime = part.inlineData.mimeType || 'audio/L16;rate=24000'
          const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000) || 24000
          const pcm = Buffer.from(part.inlineData.data, 'base64')
          if (!headersSent) {
            res.writeHead(200, {
              'Content-Type': 'audio/wav',
              'Cache-Control': 'no-store',
            })
            res.write(wavHeader(rate, null))
            headersSent = true
            clearTimeout(firstChunkTimer)
          }
          sawAudio = true
          res.write(pcm)
        }
      }
    } catch (error) {
      clearTimeout(firstChunkTimer)
      console.error('[tts-stream] relay failed', error)
      if (!headersSent) {
        // Nothing reached the client yet — try the next model/voice.
        lastStatus = 502
        continue
      }
      res.end()
      return
    }
    clearTimeout(firstChunkTimer)

    if (sawAudio) {
      preferredAttempt = { model, voice }
      console.log(
        `[tts-stream] model=${model} voice=${voice} first-byte-ok in ${Date.now() - startedAt}ms`,
      )
      res.end()
      return
    }
    // Stream ended with no audio (e.g. quota message in-band): try next.
    lastStatus = 502
  }

  writeJson(res, 502, {
    error: `Voice service error (${lastStatus}). The voice model may be unavailable for this API key.`,
  })
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body)
      return
    }
    if (typeof req.body === 'string') {
      try {
        resolve(JSON.parse(req.body))
        return
      } catch {
        resolve({})
        return
      }
    }
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        resolve({})
      }
    })
    req.on('error', () => resolve({}))
  })
}

/** Vercel / plain-Node adapter. */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }))
    return
  }
  const body = await readBody(req)
  if (body?.stream === true) {
    await streamTtsRequest(body, req.headers?.authorization, res)
    return
  }
  const { status, contentType, body: payload } = await handleTtsRequest(
    body,
    req.headers?.authorization,
  )
  res.writeHead(status, { 'Content-Type': contentType })
  res.end(payload)
}
