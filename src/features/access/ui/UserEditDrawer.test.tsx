import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { UserEditDrawer } from '@/features/access/ui/UserEditDrawer'
import { defaultSplittersPermissions, type SplittersUserProfile } from '@/features/access/model/access.types'

function usuario(over: Partial<SplittersUserProfile['permissions']> = {}): SplittersUserProfile {
  return {
    uid: 'u1',
    email: 'ana@sebratel.com.br',
    displayName: 'Ana',
    photoURL: null,
    isActive: true,
    permissions: { ...defaultSplittersPermissions, canViewGmud: true, ...over },
    createdAt: null,
    updatedAt: null,
    lastLoginAt: null,
  }
}

function abrir(user: SplittersUserProfile) {
  const onSave = vi.fn()
  render(<UserEditDrawer open user={user} onClose={() => {}} onSave={onSave} isCurrentUser={false} pending={false} />)
  return { onSave }
}

const interruptor = (nome: string) => screen.getByRole('switch', { name: nome })

describe('UserEditDrawer: configurar GMUD sem ser administrador', () => {
  it('liga "Configurar GMUD" e salva só essa permissão, sem virar admin', () => {
    const { onSave } = abrir(usuario())
    fireEvent.click(interruptor('Configurar GMUD'))
    fireEvent.click(screen.getByRole('button', { name: /salvar altera/i }))
    const { permissions } = onSave.mock.calls[0][0]
    expect(permissions.canConfigureGmud).toBe(true)
    expect(permissions.isAdmin).toBe(false)
  })

  it('sem "Ver GMUD" o interruptor fica travado', () => {
    abrir(usuario({ canViewGmud: false }))
    expect(interruptor('Configurar GMUD')).toBeDisabled()
  })

  it('desligar "Ver GMUD" desliga também a configuração', () => {
    const { onSave } = abrir(usuario({ canConfigureGmud: true }))
    fireEvent.click(interruptor('Ver GMUD'))
    fireEvent.click(screen.getByRole('button', { name: /salvar altera/i }))
    expect(onSave.mock.calls[0][0].permissions.canConfigureGmud).toBe(false)
  })
})
