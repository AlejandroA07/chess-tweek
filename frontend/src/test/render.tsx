// Testing Library, with every render wrapped in its own fresh query client, so no test sees
// another test's server data. Import from here instead of '@testing-library/react'.
import type { ReactElement, ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { render as renderUi, type RenderOptions } from '@testing-library/react'
import { HashRouter } from 'react-router'
import { createQueryClient } from '../shared/api/queryClient'

export * from '@testing-library/react'

export function render(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  const client = createQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderUi(ui, { ...options, wrapper })
}

/**
 * Renders a component on its own inside the app's kind of router, at the current `#/…` address,
 * so its router links work. `<App />` brings its own router: render it with {@link render}.
 */
export function renderWithRouter(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  const client = createQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <HashRouter>{children}</HashRouter>
    </QueryClientProvider>
  )
  return renderUi(ui, { ...options, wrapper })
}
