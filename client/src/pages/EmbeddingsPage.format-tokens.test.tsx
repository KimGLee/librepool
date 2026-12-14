// @vitest-environment jsdom
//
// #37: EmbeddingsPage must use the shared formatTokens from lib/routing, so
// token counts at/above a billion show "1.5B" instead of "1500.0M".
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@/i18n'
import EmbeddingsPage from './EmbeddingsPage'

const apiFetchMock = vi.fn()
vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}))

let root: Root
let container: HTMLDivElement

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  apiFetchMock.mockReset()
  apiFetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/embeddings/usage')) {
      return {
        families: [{ family: 'nomic-embed-text', requestsToday: 3, tokensMonth: 1_500_000_000, platform: 'ollama', quotaLabel: '' }],
        totalTokensMonth: 1_500_000_000,
        totalRequestsToday: 3,
      }
    }
    if (url.startsWith('/api/embeddings')) {
      return {
        defaultFamily: 'nomic-embed-text',
        families: [{
          family: 'nomic-embed-text', dimensions: 768, maxInputTokens: null,
          isDefault: true, providers: [],
        }],
      }
    }
    return []
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

async function flush() {
  for (let i = 0; i < 8; i++) {
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }
}

describe('EmbeddingsPage token formatting (#37)', () => {
  it('shows the month usage in billions via the shared formatTokens', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    act(() => {
      root.render(
        <QueryClientProvider client={client}>
          <I18nProvider initialLocale="en">
            <MemoryRouter><EmbeddingsPage /></MemoryRouter>
          </I18nProvider>
        </QueryClientProvider>,
      )
    })
    await flush()
    expect(container.textContent).toContain('1.5B')
    expect(container.textContent).not.toContain('1500.0M')
  })
})
