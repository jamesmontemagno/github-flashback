/** PKCE (RFC 7636) helpers: a random verifier and its S256 challenge, both base64url without padding. */

const base64Url = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomUrlSafe(byteLength = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)))
}

/** 32 random bytes encode to 43 characters: the shortest verifier the spec allows, with 256 bits of entropy. */
export function createVerifier(): string {
  return randomUrlSafe(32)
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}
