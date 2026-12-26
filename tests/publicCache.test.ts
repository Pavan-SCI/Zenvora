import test from 'node:test'
import assert from 'node:assert/strict'
import { PublicTtlCache } from '../src/lib/publicCache.ts'
import type { StorageLike } from '../src/lib/publicCache.ts'

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: key => {
      data.delete(key)
    },
  }
}

test('PublicTtlCache returns cached value before TTL expires and reloads after expiry', async () => {
  let clock = 1_000_000
  const storage = createMemoryStorage()
  const cache = new PublicTtlCache({ ttlMs: 60_000, storage, now: () => clock })

  let calls = 0
  const loader = async () => {
    calls += 1
    return [{ id: 'kandy', v: calls }]
  }

  const first = await cache.getOrLoad('tours', loader)
  assert.deepEqual(first, [{ id: 'kandy', v: 1 }])
  assert.equal(calls, 1)

  clock += 30_000
  const second = await cache.getOrLoad('tours', loader)
  assert.deepEqual(second, [{ id: 'kandy', v: 1 }])
  assert.equal(calls, 1)

  clock += 31_000
  const third = await cache.getOrLoad('tours', loader)
  assert.deepEqual(third, [{ id: 'kandy', v: 2 }])
  assert.equal(calls, 2)
})

test('PublicTtlCache deduplicates concurrent in-flight requests', async () => {
  const cache = new PublicTtlCache({ ttlMs: 60_000, storage: createMemoryStorage() })
  let calls = 0
  const loader = async () => {
    calls += 1
    await new Promise(resolve => setTimeout(resolve, 20))
    return ['slide-1', 'slide-2']
  }

  const [a, b, c] = await Promise.all([
    cache.getOrLoad('slides', loader),
    cache.getOrLoad('slides', loader),
    cache.getOrLoad('slides', loader),
  ])
  assert.equal(calls, 1)
  assert.deepEqual(a, ['slide-1', 'slide-2'])
  assert.deepEqual(b, a)
  assert.deepEqual(c, a)
})

test('PublicTtlCache serves stale cached value when backend throws (quota/outage resilience)', async () => {
  let clock = 1_000_000
  const cache = new PublicTtlCache({ ttlMs: 5_000, storage: createMemoryStorage(), now: () => clock })

  const initial = await cache.getOrLoad('tours', async () => ['ella', 'kandy'])
  assert.deepEqual(initial, ['ella', 'kandy'])

  clock += 10_000
  const fallback = await cache.getOrLoad('tours', async () => {
    throw new Error('Quota exceeded')
  })
  assert.deepEqual(fallback, ['ella', 'kandy'])
})

test('PublicTtlCache invalidate clears entry and force bypasses cache', async () => {
  const storage = createMemoryStorage()
  const cache = new PublicTtlCache({ ttlMs: 60_000, storage })
  let calls = 0
  const loader = async () => ++calls

  assert.equal(await cache.getOrLoad('k', loader), 1)
  assert.equal(await cache.getOrLoad('k', loader), 1)
  assert.equal(await cache.getOrLoad('k', loader, { force: true }), 2)
  cache.invalidate('k')
  assert.equal(await cache.getOrLoad('k', loader), 3)
})

test('PublicTtlCache persists safely across fresh instances using storage', async () => {
  const sharedStorage = createMemoryStorage()
  const clock = 1_000_000
  const writer = new PublicTtlCache({ ttlMs: 60_000, storage: sharedStorage, now: () => clock })
  writer.set('tours', [{ id: 'bentota' }])

  const reader = new PublicTtlCache({ ttlMs: 60_000, storage: sharedStorage, now: () => clock + 1_000 })
  assert.deepEqual(reader.getFresh('tours'), [{ id: 'bentota' }])
})
