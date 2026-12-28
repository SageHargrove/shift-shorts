/**
 * Signing in to Twitch. That happens on Twitch's own page, which sends you back here with a pass. The pass stays in this
 * tab, is only ever shown to Twitch, and is gone when the tab closes.
 */
import { useSyncExternalStore } from 'react'

/** Made at dev.twitch.tv/console for the address of this site. A copy of the site somewhere else needs its own. */
const CLIENT = '8v4ilqc3yfium7rwirh2u944k1k7gx'
/** Making clips, for a channel's owner and for its editors. */
const SCOPES = 'channel:manage:clips editor:manage:clips'

export interface Account {
  pass: string
  /** Twitch's number for you. */
  id: string
  login: string
}

type State = { state: 'out'; why?: string } | { state: 'checking' } | { state: 'in'; account: Account }

const PASS = 'shift-shorts:twitch'
const ASKED = 'shift-shorts:twitch-asked'

let now: State = { state: 'out' }
const listeners = new Set<() => void>()
function set(next: State) {
  now = next
  listeners.forEach((f) => f())
}

export const useAccount = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => now,
  )

export function signIn(): void {
  const state = crypto.randomUUID()
  sessionStorage.setItem(ASKED, JSON.stringify({ state, back: location.hash }))
  const q = new URLSearchParams({ client_id: CLIENT, redirect_uri: location.origin + location.pathname, response_type: 'token', scope: SCOPES, state })
  location.assign(`https://id.twitch.tv/oauth2/authorize?${q}`)
}

export function signOut(why?: string): void {
  const pass = sessionStorage.getItem(PASS)
  sessionStorage.removeItem(PASS)
  set({ state: 'out', ...(why && { why }) })
  if (pass) void fetch('https://id.twitch.tv/oauth2/revoke', { method: 'POST', body: new URLSearchParams({ client_id: CLIENT, token: pass }) }).catch(() => {})
}

export interface Answer {
  /** The page you were on before, as the part of the address after the #. */
  back: string
  pass?: string
}

/** Reads the address Twitch sent you back to. Null when this isn't one, and no pass when it isn't the answer to our question. */
export function readAnswer(url: Pick<URL, 'search' | 'hash'>, asked: string | null): Answer | null {
  const q = new URLSearchParams(url.hash.startsWith('#access_token=') ? url.hash.slice(1) : url.search)
  if (!q.has('access_token') && !(q.has('error') && q.has('state'))) return null
  let mine: { state?: unknown; back?: unknown } = {}
  try {
    mine = JSON.parse(asked ?? '{}') as typeof mine
  } catch {
    // Then it isn't the answer to anything.
  }
  const back = typeof mine.back === 'string' ? mine.back : ''
  const pass = q.get('access_token')
  return pass && mine.state && q.get('state') === mine.state ? { back, pass } : { back }
}

/** Runs before the page is drawn, so the pass is out of the address before anything can see it. */
export function start(): void {
  const answer = readAnswer(location, sessionStorage.getItem(ASKED))
  if (answer) {
    sessionStorage.removeItem(ASKED)
    history.replaceState(null, '', location.pathname + answer.back)
    if (!answer.pass) return set({ state: 'out', why: "Twitch didn't sign you in." })
    sessionStorage.setItem(PASS, answer.pass)
  }
  if (!sessionStorage.getItem(PASS)) return
  set({ state: 'checking' })
  void check()
  // Twitch wants to be asked every hour whether the pass is still good.
  setInterval(() => now.state === 'in' && void check(), 3600_000)
}

async function check(): Promise<void> {
  const pass = sessionStorage.getItem(PASS)!
  try {
    const r = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${pass}` } })
    if (r.status === 401) return signOut('Sign in to Twitch again.')
    const { user_id, login } = (await r.json()) as { user_id: string; login: string }
    set({ state: 'in', account: { pass, id: user_id, login } })
  } catch {
    if (now.state === 'checking') set({ state: 'out', why: 'Twitch did not answer. Try again in a minute.' })
  }
}

/** One question to Twitch, as you. */
export async function ask<T>(account: Account, path: string, q: Record<string, string | string[]>, method: 'GET' | 'POST' = 'GET'): Promise<T[]> {
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => [v].flat().map((x): [string, string] => [k, x])))
  const r = await fetch(`https://api.twitch.tv/helix/${path}?${query}`, { method, headers: { 'Client-Id': CLIENT, Authorization: `Bearer ${account.pass}` } })
  const body = (await r.json().catch(() => ({}))) as { data?: T[]; message?: string }
  if (r.status === 401) signOut('Sign in to Twitch again.')
  if (!r.ok) throw new TwitchSaid(r.status, body.message ?? '')
  return body.data ?? []
}

export class TwitchSaid extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(status === 401 ? 'Sign in to Twitch again.' : `Twitch said no: ${message || status}`)
    this.status = status
  }
}
