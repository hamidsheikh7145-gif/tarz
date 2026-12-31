/**
 * SHA-256 PIN hashing helper using Web Crypto API.
 * Plaintext PINs are never persisted to IndexedDB.
 */
export async function hashPin(pin: string): Promise<string> {
  const salted = `tarz-pin-v1:${pin}`
  const data = new TextEncoder().encode(salted)
  const buf = await crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(buf)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return false
  const candidate = await hashPin(pin)
  return candidate === expectedHash
}
