import { describe, expect, it } from 'vitest'

import { microsoftApiScope, readMicrosoftConfig } from './microsoft-config'

const TENANT_ID = '11111111-1111-1111-1111-111111111111'
const CLIENT_ID = '22222222-2222-2222-2222-222222222222'

describe('readMicrosoftConfig', () => {
  it('reads the tenant and client IDs', () => {
    expect(
      readMicrosoftConfig({
        VITE_MICROSOFT_TENANT_ID: ` ${TENANT_ID} `,
        VITE_MICROSOFT_CLIENT_ID: CLIENT_ID,
      }),
    ).toEqual({ tenantId: TENANT_ID, clientId: CLIENT_ID })
  })

  it('turns Microsoft sign-in off when neither ID is set', () => {
    expect(readMicrosoftConfig({})).toBeNull()
  })

  it.each([
    { VITE_MICROSOFT_TENANT_ID: TENANT_ID },
    { VITE_MICROSOFT_CLIENT_ID: CLIENT_ID },
    { VITE_MICROSOFT_TENANT_ID: TENANT_ID, VITE_MICROSOFT_CLIENT_ID: '  ' },
  ])('turns Microsoft sign-in off when only one ID is set: %j', (env) => {
    expect(readMicrosoftConfig(env)).toBeNull()
  })
})

describe('microsoftApiScope', () => {
  it('asks for the access_as_user scope of the CrewMove API', () => {
    expect(microsoftApiScope(CLIENT_ID)).toBe(
      `api://${CLIENT_ID}/access_as_user`,
    )
  })
})
