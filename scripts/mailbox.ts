import { createServer } from 'node:http'

/**
 * Stands in for the mail service on your own computer. Prints every message, and hands out the
 * last one for an address, so that the browser tests can read a code: GET /?to=ana@example.test
 */
const PORT = 4199
const last = new Map<string, string>()

createServer(async (request, response) => {
  if (request.method === 'POST') {
    let body = ''
    for await (const chunk of request) body += chunk
    const { to, subject, text }: { to: string[]; subject: string; text: string } = JSON.parse(body)
    for (const address of to) last.set(address, text)
    console.log(`Mail to ${to.join()}: ${subject}`)
    response.end('{}')
    return
  }
  const to = new URL(request.url ?? '/', 'http://localhost').searchParams.get('to') ?? ''
  response.end(last.get(to) ?? '')
})
  .on('error', () => console.log('The mailbox is running already'))
  .listen(PORT, 'localhost')
