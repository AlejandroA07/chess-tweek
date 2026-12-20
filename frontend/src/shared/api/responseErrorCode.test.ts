import { describe, expect, it } from 'vitest'
import { errorCode } from './responseErrorCode'

function response(body: string) {
  return new Response(body, { status: 400, headers: { 'Content-Type': 'application/json' } })
}

describe('errorCode', () => {
  it('reads the code of the one error shape', async () => {
    await expect(errorCode(response('{"error":"engine_busy"}'))).resolves.toBe('engine_busy')
  })

  it('ignores a body that is not JSON or has no code', async () => {
    await expect(errorCode(response('<html>'))).resolves.toBeNull()
    await expect(errorCode(response(''))).resolves.toBeNull()
    await expect(errorCode(response('{"status":400}'))).resolves.toBeNull()
    await expect(errorCode(response('null'))).resolves.toBeNull()
  })

  it('ignores a code that is not short text', async () => {
    await expect(errorCode(response('{"error":42}'))).resolves.toBeNull()
    await expect(errorCode(response(`{"error":"${'x'.repeat(65)}"}`))).resolves.toBeNull()
    await expect(errorCode(response(`{"error":"${'x'.repeat(64)}"}`))).resolves.toBe('x'.repeat(64))
  })
})
