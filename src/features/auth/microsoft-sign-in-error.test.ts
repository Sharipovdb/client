import { describe, expect, it } from 'vitest'

import { microsoftSignInError } from './microsoft-sign-in-error'

describe('microsoftSignInError', () => {
  it('tells how to link an account the backend does not know yet', () => {
    expect(
      microsoftSignInError(
        new Error('This Microsoft account is not linked to any user'),
      ),
    ).toBe(
      'This Microsoft account is not linked yet. Sign in with your password once, then choose "Link Microsoft account" in your profile menu.',
    )
  })

  it('passes any other refusal through', () => {
    expect(microsoftSignInError(new Error('Invalid Microsoft token'))).toBe(
      'Invalid Microsoft token',
    )
  })

  it('falls back to a general message', () => {
    expect(microsoftSignInError('unexpected')).toBe(
      'Could not sign in with Microsoft.',
    )
  })
})
