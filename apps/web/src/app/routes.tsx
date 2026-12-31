import type { RouteObject } from 'react-router'
import { Archive } from '../archive/archive.tsx'
import { Latest } from '../play/latest.tsx'
import { Play } from '../play/play.tsx'
import { CrashScreen, NotFound } from './problem.tsx'
import { Shell } from './shell.tsx'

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
      {
        path: 'friends',
        lazy: async () => ({ Component: (await import('../friends/friends.tsx')).FriendsPage }),
      },
      {
        path: 'friends/:username',
        lazy: async () => ({ Component: (await import('../friends/friend.tsx')).FriendPage }),
      },
      {
        path: 'settings',
        lazy: async () => ({ Component: (await import('../settings/settings.tsx')).SettingsPage }),
      },
      {
        path: 'stats',
        lazy: async () => ({ Component: (await import('../stats/stats.tsx')).StatsPage }),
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
      // Not linked anywhere. The key protects it, not the address.
      {
        path: 'admin',
        lazy: async () => ({ Component: (await import('../admin/admin.tsx')).Admin }),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]
