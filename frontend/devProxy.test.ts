import { describe, expect, it } from 'vitest'
import { APP_ORIGIN, DEV_ORIGIN, proxiedOrigin } from './devProxy.ts'

describe('proxiedOrigin', () => {
  it('presents a request from the development page as coming from the local app', () => {
    expect(proxiedOrigin(DEV_ORIGIN)).toBe(APP_ORIGIN)
  })

  it('leaves the local app origin unchanged', () => {
    expect(proxiedOrigin(APP_ORIGIN)).toBe(APP_ORIGIN)
  })

  it('never vouches for any other origin', () => {
    for (const origin of [
      'https://example.com',
      'http://localhost:5173',
      'http://127.0.0.1:5174',
      'http://127.0.0.1:5173.example.com',
      'null',
      '',
    ]) {
      expect(proxiedOrigin(origin)).toBe(origin)
    }
  })

  it('adds no origin to a request that has none', () => {
    expect(proxiedOrigin(undefined)).toBeUndefined()
  })
})
