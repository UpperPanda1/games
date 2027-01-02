import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './app/theme.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { routes } from './app/routes.tsx'
import { createQueryClient } from './lib/queries.ts'
import { applySettings } from './lib/settings.ts'
import { startSync } from './lib/sync.ts'
import { startSync2048 } from './lib/sync-2048.ts'

applySettings()
startSync()
startSync2048()

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={createBrowserRouter(routes)} />
      </QueryClientProvider>
    </StrictMode>,
  )
}
