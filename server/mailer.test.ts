import { afterEach, describe, expect, it, vi } from 'vitest'

const KEYS = ['NODE_ENV', 'VITEST', 'MAIL_DRY_RUN', 'BREVO_API_KEY', 'BREVO_SENDER_EMAIL'] as const
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<(typeof KEYS)[number], string | undefined>

const mail = { to: 'ana@correo.com', subject: 'Hola', text: 'Hola', html: '<p>Hola</p>' }

afterEach(() => {
  vi.resetModules()
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
})

describe('sendMail', () => {
  it('en desarrollo, con VITEST da el correo por enviado sin llamar a Brevo', async () => {
    process.env.NODE_ENV = 'test'
    process.env.VITEST = '1'
    delete process.env.BREVO_API_KEY
    delete process.env.BREVO_SENDER_EMAIL
    vi.resetModules()
    const { sendMail } = await import('./mailer.ts')
    await expect(sendMail(mail)).resolves.toBe(true)
  })

  it('en producción ignora el atajo VITEST: sin la clave de Brevo, el envío falla', async () => {
    process.env.NODE_ENV = 'production'
    process.env.VITEST = '1'
    delete process.env.BREVO_API_KEY
    delete process.env.BREVO_SENDER_EMAIL
    vi.resetModules()
    const { sendMail } = await import('./mailer.ts')
    await expect(sendMail(mail)).resolves.toBe(false)
  })
})
