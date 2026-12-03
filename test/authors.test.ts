import { describe, expect, it } from 'vitest'
import { dedupeAuthorNames } from '../src/core/authors.ts'

describe('dedupeAuthorNames', () => {
  it('normalizes punctuation and whitespace while preserving first spelling and citation order', () => {
    expect(
      dedupeAuthorNames([
        'Clark, George C.',
        'Clark, George C.',
        'Cain, J. Bibb',
        'Clark, George C',
        'Clark, John',
      ]),
    ).toEqual(['Clark, George C.', 'Cain, J. Bibb', 'Clark, John'])
  })

  it('matches comma and natural-order family/given forms without merging different people', () => {
    expect(dedupeAuthorNames(['George C. Clark', 'Clark, George C.', 'John Clark', 'Clark, John'])).toEqual([
      'George C. Clark',
      'John Clark',
    ])
  })

  it('preserves blank entries rather than treating them as one person', () => {
    expect(dedupeAuthorNames(['', ' ', 'Clark, George C.'])).toEqual(['', ' ', 'Clark, George C.'])
  })
})
