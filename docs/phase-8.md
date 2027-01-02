# Phase 8: a landing page, and 2048 checked from top to bottom

Asked for by the owner on January 2, 2027. The launch moves to phase 9.

1. 2048 checked from top to bottom: whether it does what it should, is as quick as a native app, and is light on the battery.
2. A landing page, simple and modern, to choose a game. Two big square icons, and each game at its own address.
3. The steps that cannot wait, and their fixes.

## The landing page

```
Phone                     Desktop
┌────────────────────┐    ┌────────────────────────────────────┐
│   Choose a game    │    │                                    │
│   ┌────────────┐   │    │           Choose a game            │
│   │  W  O      │   │    │   ┌──────────┐    ┌──────────┐     │
│   │  R  D      │   │    │   │  W  O    │    │  2  0    │     │
│   └────────────┘   │    │   │  R  D    │    │  4  8    │     │
│    Word archive    │    │   └──────────┘    └──────────┘     │
│   ┌────────────┐   │    │   Word archive        2048         │
│   │  2  0      │   │    │                                    │
│   │  4  8      │   │    │                                    │
│   └────────────┘   │    │                                    │
│        2048        │    │                                    │
│   About  Privacy   │    │           About  Privacy           │
└────────────────────┘    └────────────────────────────────────┘
```

- Each icon is four tiles in the colors of its game. Tiles are the ornament of this site, and nothing else is drawn. They follow the theme and the color scheme, because they are made of the page's own colors and not of a picture.
- The whole square with its name is one link. It is as large as the window allows, up to 320 px, and nothing scrolls from 320 x 480 on.
- It has no bars. The name at the top left of each game leads back, under "All games".
- It asks the server for nothing.

## Addresses

| Address | Leads to |
| --- | --- |
| `/` | The landing page |
| `/words` | The newest word puzzle, as `/` did before |
| `/words/archive`, `/words/play/past/5`, `/words/r/K7MPQ2` and so on | Every page of the word game |
| `/2048` and below | As before |
| `/admin` | As before, since it belongs to the site and not to a game |
| `/archive`, `/play/past/5`, `/r/K7MPQ2`, `/friends?add=ana`, `/?m=2024-05` and every other old address | The same page under `/words`, with all that follows the address |

## Choices

| Need | Choice | Reason |
| --- | --- | --- |
| The address of the word game | `/words` | The rules keep "Wordle" out of names. The code calls the game this already |
| Old links | The page itself leads on, the server does not | It works offline, and costs no request. The server sends the same file for every address anyway |
| Saved games, settings, seats in rooms | Untouched | They belong to the site's address, not to a path |
| The name on the landing page | None, only "Choose a game" | The site's name is the owner's, and "Word archive" now names one of two games |
| The installed app | Opens the landing page. A long press on its icon offers both games | The start address stays `/`, so nobody has to install it again |
