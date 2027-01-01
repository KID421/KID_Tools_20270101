// Web Push 加密（RFC 8291、RFC 8188）與 VAPID 簽章（RFC 8292），只用內建的 WebCrypto

const te = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>

export function b64url(data: ArrayBuffer | Uint8Array): string {
  let s = ''
  for (const b of data instanceof Uint8Array ? data : new Uint8Array(data)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function unb64url(s: string): Bytes {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' }
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' }

export interface Sub {
  endpoint: string
  p256dh: string
  auth: string
}
export interface Vapid {
  publicKey: string
  privateJwk: JsonWebKey
}

export async function newVapid(): Promise<Vapid> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as CryptoKeyPair
  return {
    publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
  }
}

export async function encrypt(sub: Sub, text: string): Promise<Bytes> {
  const clientPub = unb64url(sub.p256dh)
  const client = await crypto.subtle.importKey('raw', clientPub, ECDH, false, [])
  const pair = (await crypto.subtle.generateKey(ECDH, true, ['deriveBits'])) as CryptoKeyPair
  const serverPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: client }, pair.privateKey, 256))

  const ikm = await hkdf(unb64url(sub.auth), shared, concat(te.encode('WebPush: info\0'), clientPub, serverPub), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0') as Bytes, 16)
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0') as Bytes, 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  // 0x02 表示這是最後一段
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(te.encode(text), new Uint8Array([2])))

  const head = new Uint8Array(21)
  head.set(salt)
  new DataView(head.buffer).setUint32(16, 4096)
  head[20] = serverPub.length
  return concat(head, serverPub, new Uint8Array(body))
}

export async function vapidHeader(endpoint: string, vapid: Vapid, subject: string): Promise<string> {
  const part = (o: unknown) => b64url(te.encode(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: subject,
  })}`
  const { kty, crv, x, y, d } = vapid.privateJwk
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, ECDSA, false, ['sign'])
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(unsigned))
  return `vapid t=${unsigned}.${b64url(sig)}, k=${vapid.publicKey}`
}

/** 回傳推播伺服器的狀態碼；404、410 表示這台裝置已經取消訂閱 */
export async function send(sub: Sub, payload: unknown, vapid: Vapid, subject: string): Promise<number> {
  const body = await encrypt(sub, JSON.stringify(payload))
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, vapid, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body,
  })
  await res.body?.cancel()
  return res.status
}
