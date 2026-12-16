// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({ status: { token: null }, calls: [], copied: null, toasts: [] }))
vi.mock('../lib/api.js', () => ({
  api: vi.fn((path, opts = {}) => {
    const method = opts.method || 'GET'
    mocks.calls.push(`${method} ${path}`)
    if (method === 'POST') return Promise.resolve({ token: 'ftw_freshToken123', created: '2026-12-16T18:00:00.000Z' })
    if (method === 'DELETE') return Promise.resolve({ ok: true })
    return mocks.status instanceof Error ? Promise.reject(mocks.status) : Promise.resolve(mocks.status)
  }),
}))
vi.mock('../lib/clipboard.js', () => ({ copyText: vi.fn(async text => { mocks.copied = text; return true }) }))
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: m => mocks.toasts.push(m) })
  const useUI = selector => (selector ? selector(snap()) : snap())
  useUI.getState = snap
  return { useUI }
})

import WidgetTokenCard from './WidgetTokenCard.jsx'

let host, root
beforeEach(() => {
  mocks.status = { token: null }
  mocks.calls = []
  mocks.copied = null
  mocks.toasts = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const mount = async () => { await act(async () => root.render(<WidgetTokenCard />)) }
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const click = async label => { await act(async () => button(label).click()) }

describe('Home Screen widget card', () => {
  it('creates a token, shows it once, and copies the script with it filled in', async () => {
    await mount()
    expect(host.textContent).toContain('Home Screen widget')
    expect(button('Revoke')).toBeUndefined()
    await click('Create token')
    expect(mocks.calls).toContain('POST /api/account/widget-token')
    expect(host.textContent).toContain('ftw_freshToken123')
    await click('Copy widget script')
    expect(mocks.copied).toContain('const TOKEN = "ftw_freshToken123"')
    expect(mocks.copied).toContain(`const SERVER = "${location.origin}"`)
    expect(mocks.toasts).toContain('Widget script copied')
  })

  it('an existing token can be revoked, and the script cannot be copied without making a new one', async () => {
    mocks.status = { token: { created: '2026-12-01T10:00:00.000Z', lastUsed: null } }
    await mount()
    expect(host.textContent).toContain('Not used yet')
    expect(button('Copy widget script')).toBeUndefined()
    expect(host.textContent).toContain('To copy the script again, create a new token.')
    await click('Revoke')
    expect(mocks.calls).toContain('DELETE /api/account/widget-token')
    expect(button('Revoke')).toBeUndefined()
    expect(mocks.toasts).toContain('Widget token revoked')
  })

  it('stays away on a server that has no widget token', async () => {
    mocks.status = new Error('not found')
    await mount()
    expect(host.textContent).toBe('')
  })
})
