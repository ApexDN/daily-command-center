/**
 * Browser voice for Meraki chat: speech-in (mic) and speech-out (speaker).
 * Both use the free Web Speech APIs — no API key, no audio leaves the device
 * except what the browser's own speech service sends to its provider.
 */
import { auth } from './firebase'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function recognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return (ctor as SpeechRecognitionCtor | undefined) ?? null
}

export function voiceInputSupported(): boolean {
  return recognitionCtor() !== null
}

export interface ListenHandlers {
  /** Interim (still-changing) transcript. */
  onInterim?: (text: string) => void
  /** Final transcript for one utterance. */
  onFinal: (text: string) => void
  onEnd?: () => void
  onError?: (message: string) => void
}

/**
 * Start one-shot listening. Returns a stop function, or null when the
 * browser has no SpeechRecognition (e.g. desktop Firefox, iOS Safari
 * without a network connection).
 */
export function startListening(handlers: ListenHandlers): (() => void) | null {
  const Ctor = recognitionCtor()
  if (!Ctor) return null
  const rec = new Ctor()
  rec.lang = 'en-US'
  rec.interimResults = true
  rec.continuous = false

  rec.onresult = (event) => {
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i]
      const transcript = result?.[0]?.transcript ?? ''
      if (result?.isFinal) {
        handlers.onFinal(transcript.trim())
      } else {
        interim += transcript
      }
    }
    if (interim.trim()) handlers.onInterim?.(interim.trim())
  }
  rec.onerror = (event) => {
    if (event.error === 'aborted') return
    const messages: Record<string, string> = {
      'not-allowed':
        'Microphone permission was denied. Allow mic access for this site, then try again.',
      'no-speech': 'I did not hear anything. Tap the mic and try again.',
      'audio-capture': 'No microphone was found on this device.',
      network:
        'Voice input needs an internet connection in this browser. Type instead.',
    }
    handlers.onError?.(messages[event.error ?? ''] ?? `Voice input error: ${event.error ?? 'unknown'}`)
  }
  rec.onend = () => handlers.onEnd?.()

  try {
    rec.start()
  } catch {
    return null
  }
  return () => {
    try {
      rec.abort()
    } catch {
      /* already stopped */
    }
  }
}

export function voiceOutputSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('speechSynthesis' in window || typeof Audio !== 'undefined')
  )
}

/** Names that indicate a male voice on common platforms (Chrome/Android/iOS/Windows). */
const MALE_VOICE_HINTS = [
  'male',
  'guy',
  'christopher',
  'alex',
  'fred',
  'daniel',
  'arthur',
  'brian',
  'george',
  'ryan',
  'davis',
  'david',
  'james',
  'thomas',
  'charlie',
  'jack',
  'brandon',
  'christopher',
  'eric',
  'roger',
  'stephen',
  'henry',
  'oliver',
  'leo',
]

function maleVoice(): SpeechSynthesisVoice | null {
  if (!voiceOutputSupported() || !('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter((voice) =>
    voice.lang?.toLowerCase().startsWith('en'),
  )
  const pool = english.length > 0 ? english : voices
  const score = (voice: SpeechSynthesisVoice): number => {
    const name = voice.name.toLowerCase()
    let value = 0
    if (name.includes('male') && !name.includes('female')) value += 100
    for (const hint of MALE_VOICE_HINTS) {
      if (name.includes(hint)) value += 40
    }
    if (voice.lang?.toLowerCase().startsWith('en-us')) value += 10
    if (voice.localService) value += 2
    return value
  }
  return pool.sort((a, b) => score(b) - score(a))[0] ?? null
}

function speakWithBrowserVoice(clean: string): void {
  const synth = window.speechSynthesis
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(clean.slice(0, 600))
  utterance.lang = 'en-US'
  utterance.rate = 0.98
  utterance.pitch = 0.85 // slightly deeper / more mature
  const voice = maleVoice()
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  }
  synth.speak(utterance)
}

let liveObjectUrl: string | null = null
let speakGeneration = 0
let voiceAudio: HTMLAudioElement | null = null
let silentUrl: string | null = null

function getVoiceAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  if (!voiceAudio) {
    voiceAudio = new Audio()
    voiceAudio.preload = 'auto'
  }
  return voiceAudio
}

function silentWavUrl(): string {
  if (silentUrl) return silentUrl
  const samples = 100
  const buffer = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buffer)
  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 22050, true)
  view.setUint32(28, 44100, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples * 2, true)
  silentUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }))
  return silentUrl
}

/**
 * MUST be called synchronously inside a user-gesture handler (mic tap,
 * send tap). Mobile Safari refuses audio playback that does not trace back
 * to a gesture — playing a silent clip on this persistent element (plus a
 * silent utterance) unlocks later async playback, which was why voice
 * replies sometimes made no sound on phones.
 */
export function unlockVoiceAudio(): void {
  try {
    ensureAudioContext()
    const audio = getVoiceAudio()
    if (audio) {
      audio.src = silentWavUrl()
      void audio.play().catch(() => undefined)
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis
      synth.cancel()
      const utterance = new SpeechSynthesisUtterance(' ')
      utterance.volume = 0
      utterance.lang = 'en-US'
      synth.speak(utterance)
    }
  } catch {
    /* unlock is best-effort */
  }
}

function stopAudioElement(): void {
  if (voiceAudio) {
    voiceAudio.pause()
    voiceAudio.removeAttribute('src')
    voiceAudio.load()
  }
  if (liveObjectUrl) {
    URL.revokeObjectURL(liveObjectUrl)
    liveObjectUrl = null
  }
}

let audioCtx: AudioContext | null = null
let scheduledSources: AudioBufferSourceNode[] = []
let activeStreamController: AbortController | null = null

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!Ctor) return null
    audioCtx = new Ctor()
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

type StreamResult = 'played' | 'mid' | 'before'

/**
 * Stream the whole reply's audio: read PCM chunks from /api/tts and
 * schedule them on the Web Audio timeline as they arrive, so the first
 * sound plays after ~1 chunk instead of after full synthesis.
 * Returns 'before' if nothing was scheduled (caller falls back to the
 * sentence pipeline / browser voice), 'mid' if playback started then
 * failed or was stopped (caller must NOT restart — that would repeat audio).
 */
async function speakStreaming(clean: string, generation: number): Promise<StreamResult> {
  const ctx = ensureAudioContext()
  if (!ctx || !('ReadableStream' in window)) return 'before'
  let token: string | null = null
  try {
    token = (await auth?.currentUser?.getIdToken()) ?? null
  } catch {
    token = null
  }
  if (generation !== speakGeneration) return 'before'

  const controller = new AbortController()
  activeStreamController = controller
  const killer = setTimeout(() => controller.abort(), 90000)
  let scheduled = false
  let nextStart = 0
  try {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text: clean.slice(0, 1200), stream: true }),
      signal: controller.signal,
    })
    if (!response.ok || !response.body) return 'before'
    const reader = response.body.getReader()
    let pending = new Uint8Array(0)
    let headerParsed = false
    let sampleRate = 24000

    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (generation !== speakGeneration) {
        controller.abort()
        break
      }
      if (!value || value.length === 0) continue
      const merged = new Uint8Array(pending.length + value.length)
      merged.set(pending)
      merged.set(value, pending.length)
      pending = merged

      if (!headerParsed) {
        if (pending.length < 44) continue
        const view = new DataView(pending.buffer, pending.byteOffset, pending.byteLength)
        sampleRate = view.getUint32(24, true) || 24000
        pending = pending.slice(44)
        headerParsed = true
      }
      const evenLength = pending.length - (pending.length % 2)
      if (evenLength < 2) continue
      const view = new DataView(pending.buffer, pending.byteOffset, evenLength)
      const sampleCount = evenLength / 2
      const samples = new Float32Array(sampleCount)
      for (let i = 0; i < sampleCount; i += 1) {
        samples[i] = view.getInt16(i * 2, true) / 32768
      }
      pending = pending.slice(evenLength)
      const buffer = ctx.createBuffer(1, sampleCount, sampleRate)
      buffer.getChannelData(0).set(samples)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(ctx.destination)
      const when = Math.max(ctx.currentTime + 0.03, nextStart)
      try {
        source.start(when)
      } catch {
        continue
      }
      nextStart = when + buffer.duration
      scheduled = true
      scheduledSources.push(source)
      source.onended = () => {
        scheduledSources = scheduledSources.filter((item) => item !== source)
      }
    }
  } catch {
    return scheduled ? 'mid' : 'before'
  } finally {
    clearTimeout(killer)
    if (activeStreamController === controller) activeStreamController = null
  }
  if (!scheduled) return 'before'
  if (generation !== speakGeneration) return 'mid'
  const waitMs = Math.max(0, (nextStart - ctx.currentTime) * 1000)
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs))
  }
  return generation === speakGeneration ? 'played' : 'mid'
}

/** Fetch TTS audio for one sentence; resolves a blob URL or null. */
async function fetchSentenceAudio(
  sentence: string,
  token: string | null,
  generation: number,
): Promise<string | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  let response: Response
  try {
    response = await fetch('/api/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text: sentence.slice(0, 1200) }),
      signal: controller.signal,
    })
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
  if (!response.ok || generation !== speakGeneration) return null
  const blob = await response.blob()
  if (generation !== speakGeneration || blob.size === 0) return null
  return URL.createObjectURL(blob)
}

/** Play one fetched sentence on the persistent (unlocked) audio element. */
function playSentenceAudio(
  url: string,
  sentence: string,
  generation: number,
): Promise<boolean> {
  const audio = getVoiceAudio()
  if (!audio) return Promise.resolve(false)
  if (liveObjectUrl && liveObjectUrl !== url) URL.revokeObjectURL(liveObjectUrl)
  liveObjectUrl = url
  audio.src = url
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(killer)
      resolve(ok && generation === speakGeneration)
    }
    // Safety: never hang the queue if `ended` never fires.
    const killer = setTimeout(() => finish(true), 6000 + sentence.length * 150)
    audio.onended = () => finish(true)
    audio.onerror = () => finish(false)
    audio.play().catch(() => finish(false))
  })
}

/**
 * Warm the serverless chat + voice functions when the chat opens, so the
 * first real message does not pay the cold-start cost. Fire-and-forget.
 */
export function warmUpVoice(): void {
  try {
    void fetch('/api/chat', { method: 'GET' }).catch(() => undefined)
    void fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => undefined)
  } catch {
    /* warm-up is best-effort */
  }
}

/**
 * Speak text aloud with a clear, mature male voice.
 * First choice: Gemini TTS (Charon) via /api/tts — natural and server-side.
 * Fallback (no key / offline / browser without audio): the best available
 * mature male browser voice. Cancels anything currently being said first.
 */
export function speak(text: string): void {
  if (!voiceOutputSupported() || !text.trim()) return
  stopSpeaking()
  const generation = ++speakGeneration

  // Strip markdown so it is not read aloud character by character.
  const clean = text
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return

  // Sentence-by-sentence WITH PIPELINING: while sentence N plays, sentence
  // N+1 is already being synthesized, so there are no silent gaps between
  // sentences. Fetching strictly one-at-a-time (the old way) inserted a
  // multi-second TTS wait between every sentence.
  const sentences =
    clean.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ??
    [clean]
  void (async () => {
    // Fastest path: stream the whole reply and start playing chunk-by-chunk.
    const streamed = await speakStreaming(clean, generation).catch(
      () => 'before' as StreamResult,
    )
    if (generation !== speakGeneration) return
    if (streamed === 'played' || streamed === 'mid') return

    let token: string | null = null
    try {
      token = (await auth?.currentUser?.getIdToken()) ?? null
    } catch {
      token = null
    }
    if (generation !== speakGeneration) return
    let nextFetch = fetchSentenceAudio(sentences[0], token, generation)
    for (let index = 0; index < sentences.length; index += 1) {
      const url = await nextFetch
      if (generation !== speakGeneration) return
      // Prefetch the NEXT sentence before playing this one.
      nextFetch =
        index + 1 < sentences.length
          ? fetchSentenceAudio(sentences[index + 1], token, generation)
          : Promise.resolve(null)
      if (!url) {
        // Gemini unavailable (no key/offline): browser male voice reads the rest.
        if ('speechSynthesis' in window) {
          speakWithBrowserVoice(sentences.slice(index).join(' '))
        }
        return
      }
      const played = await playSentenceAudio(url, sentences[index], generation)
      if (generation !== speakGeneration) return
      if (!played) {
        if ('speechSynthesis' in window) {
          speakWithBrowserVoice(sentences.slice(index).join(' '))
        }
        return
      }
    }
  })()
}

export function stopSpeaking(): void {
  speakGeneration += 1
  activeStreamController?.abort()
  activeStreamController = null
  for (const source of scheduledSources) {
    try {
      source.stop()
    } catch {
      /* already ended */
    }
  }
  scheduledSources = []
  stopAudioElement()
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}
