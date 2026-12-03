export interface MicrosoftConfig {
  tenantId: string
  clientId: string
}

export interface MicrosoftEnv {
  VITE_MICROSOFT_TENANT_ID?: string
  VITE_MICROSOFT_CLIENT_ID?: string
}

const API_SCOPE_NAME = 'access_as_user'

export function readMicrosoftConfig(env: MicrosoftEnv): MicrosoftConfig | null {
  const tenantId = env.VITE_MICROSOFT_TENANT_ID?.trim() ?? ''
  const clientId = env.VITE_MICROSOFT_CLIENT_ID?.trim() ?? ''

  if (tenantId === '' || clientId === '') {
    return null
  }

  return { tenantId, clientId }
}

export function microsoftApiScope(clientId: string) {
  return `api://${clientId}/${API_SCOPE_NAME}`
}
