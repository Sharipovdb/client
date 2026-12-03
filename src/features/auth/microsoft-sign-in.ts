import {
  BrowserAuthError,
  BrowserAuthErrorCodes,
  createStandardPublicClientApplication,
} from '@azure/msal-browser'
import type { IPublicClientApplication } from '@azure/msal-browser'

import { microsoftApiScope, readMicrosoftConfig } from './microsoft-config'
import type { MicrosoftConfig } from './microsoft-config'

export const MICROSOFT_REDIRECT_PATH = '/microsoft-redirect.html'

const config = readMicrosoftConfig({
  VITE_MICROSOFT_TENANT_ID: import.meta.env.VITE_MICROSOFT_TENANT_ID as
    string | undefined,
  VITE_MICROSOFT_CLIENT_ID: import.meta.env.VITE_MICROSOFT_CLIENT_ID as
    string | undefined,
})

export const isMicrosoftSignInEnabled = config !== null

// Created at startup, not on click: a browser blocks a popup opened after a slow await.
const clientPromise = config === null ? null : createClient(config)

function createClient({ tenantId, clientId }: MicrosoftConfig) {
  return createStandardPublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      redirectUri: `${window.location.origin}${MICROSOFT_REDIRECT_PATH}`,
    },
  })
}

function isCancelledByUser(error: unknown) {
  return (
    error instanceof BrowserAuthError &&
    error.errorCode === BrowserAuthErrorCodes.userCancelled
  )
}

interface MicrosoftTokenOptions {
  chooseAccount?: boolean
}

// Resolves to null when the person closes the Microsoft window.
export async function acquireMicrosoftAccessToken({
  chooseAccount = false,
}: MicrosoftTokenOptions = {}): Promise<string | null> {
  if (config === null || clientPromise === null) {
    throw new Error('Microsoft sign-in is not configured.')
  }

  const client: IPublicClientApplication = await clientPromise

  try {
    const result = await client.loginPopup({
      scopes: [microsoftApiScope(config.clientId)],
      prompt: chooseAccount ? 'select_account' : undefined,
      // A popup only opens on a click and the buttons are disabled while one is open,
      // so a pending interaction found here was left by a reload in the middle of sign-in.
      overrideInteractionInProgress: true,
    })

    return result.accessToken
  } catch (error) {
    if (isCancelledByUser(error)) {
      return null
    }

    throw error
  }
}
