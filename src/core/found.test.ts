import { describe, expect, test } from 'vitest'
import { byName } from './found.ts'

describe('people by name', () => {
  const sorted = (asked: string, names: string[]) => byName(asked, names, (n) => n)
  test('the closest name comes first, whoever plays more', () => {
    expect(sorted('snairdl', ['snail', 'Snail', 'Snair', 'someone'])).toEqual(['Snair', 'snail', 'Snail', 'someone'])
  })
  test('capitals, spaces and signs do not count', () => {
    expect(sorted('somebody', ['somebodyy', 'x', 'Some-Body!'])[0]).toBe('Some-Body!')
  })
  test('names without a single letter are fine', () => {
    expect(sorted('abc', ['...', 'abc'])).toEqual(['abc', '...'])
  })
})
