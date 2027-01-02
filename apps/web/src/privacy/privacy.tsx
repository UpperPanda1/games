import styles from '../about/about.module.css'
import { GameLink } from '../app/game-link.tsx'

export function Privacy() {
  return (
    <main className={styles.page}>
      <title>Privacy</title>
      <section>
        <h1>Privacy</h1>
        <p>
          This site stores as little as it can. There are no ads, no trackers and no statistics
          about visitors, and nothing is sold or shared beyond what is listed here.
        </p>
      </section>
      <section>
        <h2>Without an account</h2>
        <p>
          Your games and settings stay in your browser. The server does not get them. Clearing the
          data of this site removes them.
        </p>
      </section>
      <section>
        <h2>With an account</h2>
        <ul>
          <li>Your username, and the name you show in rooms</li>
          <li>
            A scrambled form of your password. The password itself never leaves your device, and
            nobody can read it here
          </li>
          <li>
            Your word games: the puzzle, your guesses, whether hard mode was on, and when you
            finished
          </li>
          <li>
            Your games of 2048: score, highest tile, number of moves and the time of the last one.
            The moves themselves only until a game has ended
          </li>
          <li>
            Games of 2048 in rooms that wait for you: the room and its settings, until the room is
            gone
          </li>
          <li>
            Your friends, the requests you sent or turned down, and how many games in rooms you have
            played and won
          </li>
          <li>A cookie that keeps you signed in for up to 90 days after your last visit</li>
        </ul>
        <p>
          The site does not ask for your email address. That also means that nobody can reset a
          forgotten password.
        </p>
      </section>
      <section>
        <h2>What friends see</h2>
        <p>
          Someone is your friend once both of you have said yes. Friends see your name and username,
          your figures on the leaderboards, your guesses in finished puzzles, and the room you are
          in. You can hide the room on the <GameLink to="/friends">friends page</GameLink>, and end
          a friendship at any time. Someone you ask sees your name and username.
        </p>
      </section>
      <section>
        <h2>In a room</h2>
        <p>
          The people in the room see your name and your guesses or your board, and those with an
          account also see your username if you have one. The server erases the room as soon as
          everyone has left, or a few minutes after the last connection was lost.
        </p>
        <p>
          A game of 2048 without a clock stays for 7 days after the last visit, so that you can come
          back to it, and its results for 1 day. Players with an account find it in their list, with
          the names of the others. Without an account your browser keeps that list, and moves that
          could not be sent yet.
        </p>
      </section>
      <section>
        <h2>Against abuse</h2>
        <p>
          Your network address is used to stop floods of requests. When someone signs in, makes an
          account or changes a password, a scrambled form of it and of the username is counted for
          up to three days. Forms may be checked by Cloudflare Turnstile, which tells people from
          robots.
        </p>
      </section>
      <section>
        <h2>When you write to us</h2>
        <p>
          We get your message, the page you were on and, if you add it, your address. They are kept
          until we have dealt with them.
        </p>
      </section>
      <section>
        <h2>Who handles the data</h2>
        <p>Cloudflare runs the site and its database. Nobody else gets any of it.</p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          You can download everything or delete your account on the{' '}
          <GameLink to="/account">account page</GameLink>. Deleting removes it from the live
          database at once. Backups are overwritten within 30 days. For anything else,{' '}
          <GameLink to="/about#report">write to us</GameLink>.
        </p>
      </section>
    </main>
  )
}
