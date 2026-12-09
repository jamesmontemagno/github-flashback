import { useSyncExternalStore } from 'react'
import { getAuthConfig } from '../auth/config.ts'

// An older Pages build can outlive a broker shutdown. Once the broker explicitly declines,
// use ordinary results links for the rest of the visit, without probing on every share.
let brokerDisabled = false
const listeners = new Set<() => void>()

export function isPublicSharingEnabled(): boolean {
  return import.meta.env.VITE_PUBLIC_SHARE_LINKS_ENABLED === 'true' && getAuthConfig() !== null && !brokerDisabled
}

export function setPublicShareBrokerDisabled(disabled: boolean): void {
  if (disabled === brokerDisabled) return
  brokerDisabled = disabled
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePublicSharingEnabled(): boolean {
  return useSyncExternalStore(subscribe, isPublicSharingEnabled, isPublicSharingEnabled)
}
