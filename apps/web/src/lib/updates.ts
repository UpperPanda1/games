import { useSyncExternalStore } from 'react'

export interface Updates {
  /** Whether a newer version of the site is on the device, waiting. */
  ready(): boolean
  subscribe(listener: () => void): () => void
  /** Switches to the newest version, by reloading the page. */
  apply(): Promise<void>
}

/** Follows the service worker. Pass undefined where there is none, as in development. */
export function createUpdates(
  container: ServiceWorkerContainer | undefined,
  reload: () => void,
): Updates {
  const listeners = new Set<() => void>()
  let registration: ServiceWorkerRegistration | undefined
  let wanted = false

  /** On a first visit nothing controls the page, and the first version is not an update. */
  const waiting = () => (container?.controller ? registration?.waiting : null)
  const notify = () => {
    for (const listener of listeners) listener()
  }

  container?.addEventListener('controllerchange', () => {
    if (!wanted) return
    wanted = false
    reload()
  })
  container
    ?.register('/sw.js', { updateViaCache: 'none' })
    .then((registered) => {
      registration = registered
      registered.addEventListener('updatefound', () => {
        const next = registered.installing
        next?.addEventListener('statechange', notify)
      })
      notify()
      // An installed app can stay open for days, and would never look by itself.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registered.update().catch(() => {})
      })
    })
    .catch(() => {
      // Refused, for example in a private window. The site works without it.
    })

  return {
    ready: () => Boolean(waiting()),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async apply() {
      if (!waiting()) {
        await registration?.update().catch(() => {})
        const installing = registration?.installing
        if (installing) {
          await new Promise((done) => {
            installing.addEventListener('statechange', done, { once: true })
          })
        }
      }
      const next = waiting()
      if (!next) return reload()
      wanted = true
      next.postMessage('update')
    },
  }
}

export const updates = createUpdates(
  import.meta.env.PROD ? navigator.serviceWorker : undefined,
  () => window.location.reload(),
)

export function useUpdateReady(): boolean {
  return useSyncExternalStore(updates.subscribe, updates.ready)
}
