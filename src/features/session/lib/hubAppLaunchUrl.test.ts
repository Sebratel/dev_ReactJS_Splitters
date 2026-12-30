import { describe, expect, it } from 'vitest'

// hubSso.ts importa o firebase: o teste só usa a função pura, então o módulo é simulado.
import { vi } from 'vitest'
vi.mock('@/shared/config/firebase', () => ({ firebaseApp: null, firebaseAuth: null, firestoreDb: null }))

import { hubAppLaunchUrl } from '@/features/session/lib/hubSso'

const HUB = 'https://hub.exemplo.com'

describe('hubAppLaunchUrl', () => {
  it('leva o Hub a abrir o Splitters já na tela pedida', () => {
    expect(hubAppLaunchUrl(HUB, 'app-splitters-sebratel', '/gmud/1935099')).toBe(
      'https://hub.exemplo.com/app/app-splitters-sebratel?destino=%2Fgmud%2F1935099',
    )
    expect(hubAppLaunchUrl(`${HUB}/`, 'app-x', '/gmud/7?aba=a')).toBe(
      'https://hub.exemplo.com/app/app-x?destino=%2Fgmud%2F7%3Faba%3Da',
    )
  })

  it('sem id do app ou sem destino útil, cai no endereço do Hub', () => {
    expect(hubAppLaunchUrl(HUB, null, '/gmud/1')).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', null)).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', '/')).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', '/login')).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', '//evil.example.com')).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', 'https://evil.example.com')).toBe(HUB)
    expect(hubAppLaunchUrl(HUB, 'app-x', '/a\\b')).toBe(HUB)
  })
})
