import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createUpdates } from '../src/lib/updates.ts'

class FakeWorker extends EventTarget {
  state = 'installing'
  postMessage = vi.fn()
  become(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  update = vi.fn(async () => {})
  /** A new build arrives and finishes installing. */
  deliver() {
    const worker = new FakeWorker()
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
    this.installing = null
    this.waiting = worker
    worker.become('installed')
    return worker
  }
}

describe('new versions of the site', () => {
  let registration: FakeRegistration
  let container: EventTarget & { controller: unknown; register: () => Promise<FakeRegistration> }
  let reload: ReturnType<typeof vi.fn<() => void>>
  const start = async () => {
    const updates = createUpdates(container as unknown as ServiceWorkerContainer, reload)
    await vi.waitFor(() => expect(container.register).toHaveBeenCalled())
    await Promise.resolve()
    return updates
  }

  beforeEach(() => {
    registration = new FakeRegistration()
    container = Object.assign(new EventTarget(), {
      controller: {},
      register: vi.fn(async () => registration),
    })
    reload = vi.fn()
  })

  it('stays quiet on the very first visit', async () => {
    container.controller = null
    const updates = await start()
    registration.deliver()
    expect(updates.ready()).toBe(false)
  })

  it('offers a version that arrives, and one that was waiting already', async () => {
    const updates = await start()
    const listener = vi.fn()
    updates.subscribe(listener)
    expect(updates.ready()).toBe(false)
    registration.deliver()
    expect(updates.ready()).toBe(true)
    expect(listener).toHaveBeenCalled()

    expect((await start()).ready()).toBe(true)
  })

  it('reloads once, and only after the new version has taken over', async () => {
    const updates = await start()
    const worker = registration.deliver()
    updates.apply()
    expect(worker.postMessage).toHaveBeenCalledWith('update')
    expect(reload).not.toHaveBeenCalled()
    container.dispatchEvent(new Event('controllerchange'))
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload a tab that did not ask, but offers it when another tab updated', async () => {
    const updates = await start()
    registration.deliver()
    registration.waiting = null
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()
    // The files of the version in this tab are gone from the device.
    expect(updates.ready()).toBe(true)
    await updates.apply()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when the first version takes over a first visit', async () => {
    container.controller = null
    const updates = await start()
    container.controller = {}
    container.dispatchEvent(new Event('controllerchange'))
    expect(updates.ready()).toBe(false)
  })

  it('looks for a new version first when a room says that this one is too old', async () => {
    const updates = await start()
    registration.update.mockImplementation(async () => {
      registration.deliver()
    })
    await updates.apply()
    expect(registration.waiting?.postMessage).toHaveBeenCalledWith('update')
  })

  it('waits for a version that is still being fetched', async () => {
    const updates = await start()
    registration.update.mockImplementation(async () => {
      registration.installing = new FakeWorker()
    })
    const applied = updates.apply()
    await vi.waitFor(() => expect(registration.installing).not.toBeNull())
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(reload).not.toHaveBeenCalled()
    registration.waiting = registration.installing
    registration.installing?.become('installed')
    await applied
    expect(registration.waiting?.postMessage).toHaveBeenCalledWith('update')
  })

  it('simply reloads when there is nothing newer, or no service worker', async () => {
    await (await start()).apply()
    expect(reload).toHaveBeenCalledTimes(1)
    await createUpdates(undefined, reload).apply()
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
