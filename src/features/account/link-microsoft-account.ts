import { acquireMicrosoftAccessToken } from '@/features/auth/microsoft-sign-in'
import { apiClient } from '@/lib/api-client'
import type { ApiResponse } from '@/lib/api-client'
import { ensureSucceeded } from '@/lib/api-response'

// Resolves to false when the Microsoft window is closed. Linking another account
// replaces the one linked before.
export async function linkMicrosoftAccount() {
  const accessToken = await acquireMicrosoftAccessToken({ chooseAccount: true })

  if (accessToken === null) {
    return false
  }

  const response = await apiClient.post<ApiResponse<null>>(
    '/api/Auth/LinkMicrosoft',
    { accessToken },
  )

  ensureSucceeded(response.data, 'Could not link the Microsoft account.')

  return true
}
