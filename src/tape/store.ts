/** Keeps things in this browser that don't fit in a line of text: a folder, and what was found in its files. */

const NAME = 'things'
let opened: Promise<IDBDatabase> | undefined

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error ?? new Error("This browser can't store anything."))
  })

function open(): Promise<IDBDatabase> {
  const asked = indexedDB.open('shift-shorts', 1)
  asked.onupgradeneeded = () => asked.result.createObjectStore(NAME)
  return done(asked)
}

const things = async (mode: IDBTransactionMode) => (await (opened ??= open())).transaction(NAME, mode).objectStore(NAME)

/** Private windows can refuse all of this. Then nothing is remembered. */
export const recall = async <T>(key: string): Promise<T | null> =>
  things('readonly').then(
    (s) => done(s.get(key) as IDBRequest<T | undefined>).then((x) => x ?? null),
    () => null,
  )
export const remember = async (key: string, value: unknown): Promise<void> => {
  await things('readwrite').then((s) => done(s.put(value, key)), () => {})
}
export const forget = async (key: string): Promise<void> => {
  await things('readwrite').then((s) => done(s.delete(key)), () => {})
}
