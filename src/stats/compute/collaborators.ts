/** People the user worked with most: authors of threads they reviewed or joined (humans only, never themselves). */
import type { RawThread } from '../../data/types.ts'
import type { Collaborator } from '../types.ts'
import { isBotLogin, sameLogin } from './shared.ts'

export const MAX_COLLABORATORS = 5

export function computeCollaborators(
  username: string,
  reviewedThreads: readonly RawThread[],
  commentedThreads: readonly RawThread[],
): Collaborator[] {
  const people = new Map<string, Collaborator>()
  for (const thread of [...reviewedThreads, ...commentedThreads]) {
    const login = thread.author
    if (!login || thread.authorIsBot || sameLogin(login, username) || isBotLogin(login)) continue
    const key = login.toLowerCase()
    const person = people.get(key)
    if (person) {
      person.interactions += 1
      if (!person.avatarUrl) person.avatarUrl = thread.authorAvatarUrl
    } else {
      people.set(key, { login, avatarUrl: thread.authorAvatarUrl, interactions: 1 })
    }
  }
  return [...people.values()]
    .sort((a, b) => b.interactions - a.interactions || a.login.toLowerCase().localeCompare(b.login.toLowerCase(), 'en'))
    .slice(0, MAX_COLLABORATORS)
}
