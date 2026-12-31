import type { RouteObject } from 'react-router'
import { Archive } from '../archive/archive.tsx'
import { Play } from '../play/play.tsx'
import { CrashScreen, NotFound } from './problem.tsx'
import { Shell } from './shell.tsx'

/** Archive and play come with the first load. Everything else is fetched when it is opened. */
export const routes: RouteObject[] = [
  {
    element: <Shell />,
    errorElement: <CrashScreen />,
    children: [
      { index: true, element: <Archive /> },
      { path: 'play/past/:no', element: <Play /> },
      {
        path: 'rooms',
        lazy: async () => ({ Component: (await import('../room/rooms.tsx')).Rooms }),
      },
      {
        path: 'r/:code',
        lazy: async () => ({ Component: (await import('../room/room.tsx')).RoomPage }),
      },
      {
        path: 'settings',
        lazy: async () => ({ Component: (await import('../settings/settings.tsx')).SettingsPage }),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]
