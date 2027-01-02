import { Navigate, type RouteObject } from 'react-router'
import { Archive } from '../archive/archive.tsx'
import { Latest } from '../play/latest.tsx'
import { Play } from '../play/play.tsx'
import { CrashScreen, NotFound } from './problem.tsx'
import { Shell } from './shell.tsx'

/** Pages that every game has under its own address. They look at it to know where they are. */
const SHARED: RouteObject[] = [
  {
    path: 'friends',
    lazy: async () => ({ Component: (await import('../friends/friends.tsx')).FriendsPage }),
  },
  {
    path: 'about',
    lazy: async () => ({ Component: (await import('../about/about.tsx')).About }),
  },
  {
    path: 'account',
    lazy: async () => ({ Component: (await import('../account/account.tsx')).AccountPage }),
  },
  {
    path: 'privacy',
    lazy: async () => ({ Component: (await import('../privacy/privacy.tsx')).Privacy }),
  },
]

/** Archive and play come with the first load. Everything else is fetched when it is opened. */
export const routes: RouteObject[] = [
  {
    element: <Shell />,
    errorElement: <CrashScreen />,
    children: [
      { index: true, element: <Latest /> },
      { path: 'archive', element: <Archive /> },
      { path: 'play/past/:no', element: <Play /> },
      {
        path: 'rooms',
        lazy: async () => ({ Component: (await import('../room/rooms.tsx')).Rooms }),
      },
      {
        path: 'r/:code',
        lazy: async () => ({ Component: (await import('../room/room.tsx')).RoomPage }),
      },
      ...SHARED,
      // Each friend had a page of their own once.
      { path: 'friends/:username', element: <Navigate to="/friends" replace /> },
      {
        path: 'settings',
        lazy: async () => ({ Component: (await import('../settings/settings.tsx')).SettingsPage }),
      },
      {
        path: 'stats',
        lazy: async () => ({ Component: (await import('../stats/stats.tsx')).StatsPage }),
      },
      // Not linked anywhere. The key protects it, not the address.
      {
        path: 'admin',
        lazy: async () => ({ Component: (await import('../admin/admin.tsx')).Admin }),
      },
      {
        path: '2048',
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('../2048/play.tsx')).Play2048 }),
          },
          {
            path: 'rooms',
            lazy: async () => ({ Component: (await import('../2048/room/rooms.tsx')).Rooms2048 }),
          },
          {
            path: 'r/:code',
            lazy: async () => ({ Component: (await import('../2048/room/room.tsx')).Room2048Page }),
          },
          {
            path: 'stats',
            lazy: async () => ({ Component: (await import('../2048/stats.tsx')).Stats2048 }),
          },
          {
            path: 'settings',
            lazy: async () => ({
              Component: (await import('../settings/settings.tsx')).Settings2048,
            }),
          },
          ...SHARED,
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]
