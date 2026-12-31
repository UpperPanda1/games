import { Link } from 'react-router'
import styles from '../about/about.module.css'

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
          <li>Your email address, to sign you in</li>
          <li>Your name, if you enter one or your Google account has one</li>
          <li>
            Your games: the puzzle, your guesses, whether hard mode was on, and when you finished
          </li>
          <li>A cookie that keeps you signed in for up to 90 days after your last visit</li>
        </ul>
        <p>
          If you sign in with Google, the site learns your address and name, and nothing else. It
          keeps no access to your Google account.
        </p>
      </section>
      <section>
        <h2>In a room</h2>
        <p>
          The people in the room see your name and your guesses. The server erases both five minutes
          after everyone has left.
        </p>
      </section>
      <section>
        <h2>Against abuse</h2>
        <p>
          Your network address is used to stop floods of requests. For sign-in codes, a scrambled
          form of it and of your email address is counted for up to three days. An address that asks
          for a code but never uses it is erased within two days. Forms may be checked by Cloudflare
          Turnstile, which tells people from robots.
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
        <ul>
          <li>Cloudflare runs the site and its database</li>
          <li>Resend delivers the emails with sign-in codes</li>
          <li>Google, only if you choose to sign in with it</li>
        </ul>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          You can download everything or delete your account on the{' '}
          <Link to="/account">account page</Link>. Deleting removes it from the live database at
          once. Backups are overwritten within 30 days. For anything else,{' '}
          <Link to="/about#report">write to us</Link>.
        </p>
      </section>
    </main>
  )
}
