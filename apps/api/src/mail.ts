import type { AppEnv } from './env.ts'
import { SITE_NAME } from './site.ts'

interface Mail {
  to: string
  subject: string
  text: string
}

export const CODE_MINUTES = 10

export function sendCode(env: AppEnv, email: string, code: string): Promise<void> {
  return sendMail(env, {
    to: email,
    subject: `${code} is your code for ${SITE_NAME}`,
    text: `Your code is ${code}. It works for ${CODE_MINUTES} minutes.

If you did not ask for it, you can ignore this message. Nobody can sign in without the code.`,
  })
}

/** The only place that knows the mail service. Throws if the message was not taken. */
async function sendMail(env: AppEnv, { to, subject, text }: Mail): Promise<void> {
  const response = await fetch(env.MAIL_URL ?? 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.MAIL_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
  })
  // The answer can repeat the address, so only the number goes to the logs.
  if (!response.ok) throw new Error(`The mail service answered ${response.status}`)
}
