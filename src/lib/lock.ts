/**
 * Device app lock: Face ID / Touch ID via WebAuthn (platform authenticator,
 * private key stays in the device secure enclave — only the public key is
 * stored here) with a hashed-PIN fallback for devices without biometrics.
 *
 * This is a UI lock for casual access protection (someone picking up an
 * unlocked laptop/phone). The config is per-device and per-account; the
 * PIN hash never leaves this browser's localStorage.
 */

export interface StoredCredential {
  id: string // base64url credential id
  publicKey: string // base64 SPKI public key
  label: string
  createdAt: string
}

export interface LockConfig {
  uid: string
  pin?: { salt: string; hash: string }
  credentials: StoredCredential[]
  /** 0 = lock only on app open; otherwise auto-lock after N idle minutes. */
  idleMinutes: number
}

const STORAGE_KEY = 'meraki-lock-v1'

/**
 * Set in sessionStorage before a Google re-auth from the lock screen.
 * If sign-in falls back to a redirect (Safari popup blocked), the flag
 * survives the round-trip and App clears the lock once auth is restored.
 */
export const LOCK_RESET_KEY = 'meraki-lock-reset'

const encoder = new TextEncoder()

function bufferToB64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function b64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function toB64Url(bytes: Uint8Array): string {
  return bufferToB64(bytes)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function fromB64Url(value: string): Uint8Array {
  const b64 = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')
  return b64ToBytes(padded)
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return copy
}

async function sha256(data: BufferSource): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return new Uint8Array(digest)
}

export function loadLock(uid: string): LockConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LockConfig
    if (parsed.uid !== uid) return null
    return {
      ...parsed,
      credentials: parsed.credentials ?? [],
      idleMinutes: parsed.idleMinutes ?? 0,
    }
  } catch {
    return null
  }
}

export function saveLock(config: LockConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    // storage unavailable; lock simply won't persist
  }
}

export function clearLock(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function lockIsEnabled(uid: string): boolean {
  const config = loadLock(uid)
  return Boolean(config && (config.pin || config.credentials.length > 0))
}

// ---------------------------------------------------------------------------
// PIN
// ---------------------------------------------------------------------------

export async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const material = new Uint8Array(salt.length + pin.length)
  material.set(salt, 0)
  material.set(encoder.encode(pin), salt.length)
  const hash = await sha256(material)
  return { salt: bufferToB64(salt), hash: bufferToB64(hash) }
}

export async function verifyPin(
  pin: string,
  stored: { salt: string; hash: string },
): Promise<boolean> {
  const salt = b64ToBytes(stored.salt)
  const material = new Uint8Array(salt.length + pin.length)
  material.set(salt, 0)
  material.set(encoder.encode(pin), salt.length)
  const hash = await sha256(material)
  return bufferToB64(hash) === stored.hash
}

// ---------------------------------------------------------------------------
// WebAuthn (Face ID / Touch ID platform authenticator)
// ---------------------------------------------------------------------------

export async function biometricAvailable(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) {
      return false
    }
    const checker = window.PublicKeyCredential
      .isUserVerifyingPlatformAuthenticatorAvailable as
      | (() => Promise<boolean>)
      | undefined
    if (checker) return await checker.call(window.PublicKeyCredential)
    return true
  } catch {
    return false
  }
}

/** Minimal CBOR decoder — enough for attestationObject / COSE keys. */
function decodeCbor(bytes: Uint8Array, pos: { i: number }): unknown {
  const readHead = (): { major: number; value: number } => {
    const major = bytes[pos.i] >> 5
    const info = bytes[pos.i] & 0x1f
    pos.i += 1
    if (info < 24) return { major, value: info }
    if (info === 24) return { major, value: bytes[pos.i++] }
    if (info === 25) {
      const value = (bytes[pos.i] << 8) | bytes[pos.i + 1]
      pos.i += 2
      return { major, value }
    }
    if (info === 26) {
      const value =
        ((bytes[pos.i] << 24) |
          (bytes[pos.i + 1] << 16) |
          (bytes[pos.i + 2] << 8) |
          bytes[pos.i + 3]) >>>
        0
      pos.i += 4
      return { major, value }
    }
    // 64-bit argument (values we care about are small)
    let big = 0n
    for (let i = 0; i < 8; i++) big = (big << 8n) | BigInt(bytes[pos.i++])
    return { major, value: Number(big) }
  }

  const { major, value } = readHead()
  switch (major) {
    case 0:
      return value
    case 1:
      return -1 - value
    case 2: {
      const out = bytes.slice(pos.i, pos.i + value)
      pos.i += value
      return out
    }
    case 3: {
      const out = new TextDecoder().decode(bytes.slice(pos.i, pos.i + value))
      pos.i += value
      return out
    }
    case 4: {
      const arr: unknown[] = []
      for (let i = 0; i < value; i++) arr.push(decodeCbor(bytes, pos))
      return arr
    }
    case 5: {
      const map = new Map<unknown, unknown>()
      for (let i = 0; i < value; i++) {
        const key = decodeCbor(bytes, pos)
        map.set(key, decodeCbor(bytes, pos))
      }
      return map
    }
    default:
      return null
  }
}

export async function publicKeySpkiFromAttestation(
  response: AuthenticatorAttestationResponse,
): Promise<string> {
  const maybe = response as unknown as {
    getPublicKey?: () => ArrayBufferLike | null
  }
  if (typeof maybe.getPublicKey === 'function') {
    try {
      const spki = maybe.getPublicKey()
      if (spki) return bufferToB64(new Uint8Array(spki))
    } catch {
      // fall through to attestationObject parsing
    }
  }
  const attestation = decodeCbor(new Uint8Array(response.attestationObject), {
    i: 0,
  }) as Map<unknown, unknown>
  const authData = attestation.get('authData') as Uint8Array
  // authData: rpIdHash(32) + flags(1) + signCount(4) = 37-byte header, then
  // attested credential data when flag 0x40 is set: aaguid(16) +
  // credentialIdLength(2) + credentialId + COSE public key CBOR.
  const flags = authData[32]
  let offset = 37
  if (flags & 0x40) {
    offset += 16
    const credentialIdLength = (authData[offset] << 8) | authData[offset + 1]
    offset += 2 + credentialIdLength
  }
  const cose = decodeCbor(authData.slice(offset), { i: 0 }) as Map<
    unknown,
    unknown
  >
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: toB64Url(cose.get(-2) as Uint8Array),
    y: toB64Url(cose.get(-3) as Uint8Array),
    ext: true,
  }
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify'],
  )
  const spki = await crypto.subtle.exportKey('spki', key)
  return bufferToB64(new Uint8Array(spki))
}

/**
 * Registers this device's Face ID / Touch ID as a Meraki unlock method.
 * Throws with a friendly message when biometrics are unavailable.
 */
export async function registerBiometric(
  uid: string,
  label: string,
): Promise<StoredCredential> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    throw new Error('Face ID / Touch ID is not supported in this browser.')
  }
  if (!(await biometricAvailable())) {
    throw new Error(
      'No Face ID / Touch ID found on this device. Use a PIN instead.',
    )
  }
  const userId = (await sha256(encoder.encode(uid))).slice(0, 16)
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Meraki', id: window.location.hostname },
      user: { id: toArrayBuffer(userId), name: uid, displayName: 'Meraki user' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'discouraged',
        userVerification: 'required',
      },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null
  if (!credential) {
    throw new Error('Face ID / Touch ID registration was cancelled.')
  }
  const publicKey = await publicKeySpkiFromAttestation(
    credential.response as AuthenticatorAttestationResponse,
  )
  return {
    id: toB64Url(new Uint8Array(credential.rawId)),
    publicKey,
    label,
    createdAt: new Date().toISOString(),
  }
}

/**
 * WebAuthn authenticators return ES256 signatures in ASN.1 DER format,
 * while WebCrypto's subtle.verify() expects raw r || s (64 bytes for
 * P-256). Convert DER -> raw; a 64-byte input is already raw.
 */
export function derToRawSignature(signature: Uint8Array): Uint8Array {
  if (signature.length === 64) return signature
  let i = 0
  const readLength = (): number => {
    const first = signature[i++]
    if (first < 0x80) return first
    const count = first & 0x7f
    let value = 0
    for (let n = 0; n < count; n++) value = (value << 8) | signature[i++]
    return value
  }
  if (signature[i++] !== 0x30) throw new Error('Invalid DER signature.')
  readLength() // total SEQUENCE length (rest of the buffer)
  const readInteger = (): Uint8Array => {
    if (signature[i++] !== 0x02) throw new Error('Invalid DER signature.')
    const len = readLength()
    const bytes = signature.slice(i, i + len)
    i += len
    // Strip the sign-padding zero byte, then left-pad to 32 bytes.
    let start = 0
    while (start < bytes.length - 1 && bytes[start] === 0) start++
    const trimmed = bytes.slice(start)
    if (trimmed.length > 32) throw new Error('Invalid DER signature.')
    const out = new Uint8Array(32)
    out.set(trimmed, 32 - trimmed.length)
    return out
  }
  const raw = new Uint8Array(64)
  raw.set(readInteger(), 0)
  raw.set(readInteger(), 32)
  return raw
}

/** Verifies a Face ID / Touch ID assertion against a stored credential. */
export async function verifyBiometric(config: LockConfig): Promise<boolean> {
  if (config.credentials.length === 0) return false
  const assertion = (await navigator.credentials.get({
    publicKey: {
      rpId: window.location.hostname,
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: config.credentials.map((cred) => ({
        id: toArrayBuffer(fromB64Url(cred.id)),
        type: 'public-key' as const,
        transports: ['internal'] as AuthenticatorTransport[],
      })),
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!assertion) return false

  const response = assertion.response as AuthenticatorAssertionResponse
  const assertionId = toB64Url(new Uint8Array(assertion.rawId))
  const stored = config.credentials.find((cred) => cred.id === assertionId)
  if (!stored) return false

  const publicKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(b64ToBytes(stored.publicKey)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )
  const clientHash = await sha256(response.clientDataJSON)
  const data = new Uint8Array(
    response.authenticatorData.byteLength + clientHash.length,
  )
  data.set(new Uint8Array(response.authenticatorData), 0)
  data.set(clientHash, response.authenticatorData.byteLength)
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    toArrayBuffer(derToRawSignature(new Uint8Array(response.signature))),
    toArrayBuffer(data),
  )
}
