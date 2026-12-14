// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@/i18n'
import { DiscoverModelsDialog } from './discover-models-dialog'

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn(() => new Promise(() => {})) }))

const WARNING = 'can include paid models'
let root: Root
let container: HTMLDivElement

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterEach(() => { act(() => root.unmount()); container.remove() })

function open(builtin: boolean) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">
        <DiscoverModelsDialog open onOpenChange={() => {}} endpoint={{ keyId: 1 }} builtin={builtin} />
      </I18nProvider>
    </QueryClientProvider>,
  ))
}

describe('DiscoverModelsDialog', () => {
  it('warns about paid models for a built-in provider', () => {
    open(true)
    expect(document.body.textContent).toContain(WARNING)
  })

  it('does not warn for your own custom endpoint', () => {
    open(false)
    expect(document.body.textContent).toContain('Cancel')
    expect(document.body.textContent).not.toContain(WARNING)
  })
})
