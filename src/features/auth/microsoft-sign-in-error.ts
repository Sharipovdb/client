import { getErrorMessage } from '@/lib/api-error'

const NOT_LINKED_MESSAGE = 'This Microsoft account is not linked to any user'

// The backend cannot know who an unlinked Microsoft account belongs to, so the person
// has to say it once: sign in with the password and link the account from the menu.
export function microsoftSignInError(error: unknown) {
  const message = getErrorMessage(error, 'Could not sign in with Microsoft.')

  return message === NOT_LINKED_MESSAGE
    ? 'This Microsoft account is not linked yet. Sign in with your password once, then choose "Link Microsoft account" in your profile menu.'
    : message
}
