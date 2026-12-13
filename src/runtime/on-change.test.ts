import { expect, test, vi } from 'vitest'
import { onChange } from './on-change.ts'

test('calls only when the value is a different one than at the last call', () => {
  let address = '/clients'
  const run = vi.fn()
  const check = onChange(() => address, run)
  check()
  expect(run).not.toHaveBeenCalled()
  address = '/clients/42'
  check()
  check()
  expect(run).toHaveBeenCalledTimes(1)
})
