import assert from 'node:assert/strict'
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto'
import { test } from 'node:test'
import * as ece from 'http_ece'
import { b64url, encrypt, newVapid, vapidHeader } from '../supabase/functions/kid-remind/webpush.ts'

test('瀏覽器能解開加密的推播內容', async () => {
  const browser = createECDH('prime256v1')
  browser.generateKeys()
  const auth = randomBytes(16)
  const text = JSON.stringify({ title: '看書 📖' })
  const body = await encrypt({ endpoint: '', p256dh: b64url(browser.getPublicKey()), auth: b64url(auth) }, text)
  const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: browser, authSecret: auth })
  assert.equal(plain.toString(), text)
})

test('VAPID 簽章有效', async () => {
  const v = await newVapid()
  const h = await vapidHeader('https://push.example.com/abc', v, 'https://example.com')
  const [, jwt, key] = h.match(/^vapid t=(.+), k=(.+)$/)!
  assert.equal(key, v.publicKey)
  const [a, b, sig] = jwt.split('.')
  assert.equal(JSON.parse(Buffer.from(b, 'base64url').toString()).aud, 'https://push.example.com')
  const { kty, crv, x, y } = v.privateJwk
  const pub = createPublicKey({ key: { kty, crv, x, y } as never, format: 'jwk' })
  assert.ok(verify('sha256', Buffer.from(`${a}.${b}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')))
})
