import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { loadGames, nextUnplayed, saveGame, useGames } from '../src/lib/games.ts'

const finished = (at: number) => ({ guesses: ['crane'], hard: false, finishedAt: at })

describe('saved games', () => {
  it('come back after a reload', () => {
    saveGame(1062, { guesses: ['slate', 'crane'], hard: true, finishedAt: 5 })
    saveGame(7, { guesses: ['slate'], hard: false, finishedAt: null })
    expect(loadGames()).toEqual(
      new Map([
        [7, { guesses: ['slate'], hard: false, finishedAt: null }],
        [1062, { guesses: ['slate', 'crane'], hard: true, finishedAt: 5 }],
      ]),
    )
  })

  it('skips anything damaged instead of failing', () => {
    localStorage.setItem('game:past:1', '{')
    localStorage.setItem('game:past:2', '{"g":"slate,toolong","h":0,"at":null}')
    localStorage.setItem('game:past:x', '{"g":"slate","h":0,"at":null}')
    localStorage.setItem('other', 'text')
    saveGame(3, finished(1))
    expect([...loadGames().keys()]).toEqual([3])
  })

  it('notice a game finished in another tab, even with no calendar on screen', () => {
    saveGame(5, { guesses: ['slate'], hard: false, finishedAt: null })
    // What another tab does: it writes the key, and this tab gets an event.
    localStorage.setItem('game:past:5', '{"g":"slate,crane","h":0,"at":9}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'game:past:5' }))
    const { result } = renderHook(() => useGames())
    expect(result.current.get(5)).toEqual({
      guesses: ['slate', 'crane'],
      hard: false,
      finishedAt: 9,
    })
  })

  it('reports when the browser cannot save', () => {
    const setItem = () => {
      throw new Error('Quota')
    }
    vi.stubGlobal('localStorage', { setItem })
    expect(saveGame(1, finished(1))).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('nextUnplayed', () => {
  const played = (...numbers: number[]) => new Map(numbers.map((no) => [no, finished(1)]))

  it('starts with the newest when nothing was played', () => {
    expect(nextUnplayed(played(), 10, null)).toBe(9)
  })

  it('goes forward from a puzzle and wraps around at the end', () => {
    expect(nextUnplayed(played(4, 5, 6), 10, 4)).toBe(7)
    expect(nextUnplayed(played(9, 0), 10, 9)).toBe(1)
  })

  it('counts a game in progress as unplayed', () => {
    const games = new Map([[5, { guesses: ['slate'], hard: false, finishedAt: null }]])
    expect(nextUnplayed(games, 10, 4)).toBe(5)
  })

  it('returns null when everything is finished', () => {
    expect(nextUnplayed(played(0, 1, 2), 3, 2)).toBeNull()
  })
})
