/** Both want it, so they are friends. `?1` is the player. */
export const FRIENDS = `
SELECT mine.friend_id AS id, max(mine.at, theirs.at) AS since
FROM friends mine JOIN friends theirs
  ON theirs.user_id = mine.friend_id AND theirs.friend_id = mine.user_id
WHERE mine.user_id = ?1 AND mine.state = 'yes' AND theirs.state = 'yes'`

/** A player and all friends. */
export const CIRCLE = `SELECT ?1 AS id UNION ALL SELECT id FROM (${FRIENDS})`
