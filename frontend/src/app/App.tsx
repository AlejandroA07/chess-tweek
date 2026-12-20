import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createHashRouter, RouterProvider } from 'react-router'
import { createQueryClient } from '../shared/api/queryClient'
import { appRoutes, followRetiredAddress } from './routes'

/** The application: the query client every server read goes through, and the router. */
export function App() {
  const [queryClient] = useState(createQueryClient)
  // One router for the app's lifetime, made when it mounts so it starts at the current address.
  const [router] = useState(() => {
    followRetiredAddress()
    return createHashRouter(appRoutes)
  })
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
