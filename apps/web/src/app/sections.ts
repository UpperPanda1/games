export interface Section {
  name: string
  to: string
  /** Addresses that belong to it. */
  own: RegExp
}

/** The parts of the site, in the order of the bar and the menu. */
export const SECTIONS: readonly Section[] = [
  { name: 'Play', to: '/', own: /^\/(play\/|$)/ },
  { name: 'Archive', to: '/archive', own: /^\/archive$/ },
  { name: 'Rooms', to: '/rooms', own: /^\/(rooms$|r\/)/ },
  { name: 'Friends', to: '/friends', own: /^\/friends/ },
  { name: 'Stats', to: '/stats', own: /^\/stats$/ },
]
