// Envío de correo transaccional con la API REST de Brevo (sin dependencias: solo fetch).
// Variables: BREVO_API_KEY (secreta), BREVO_SENDER_EMAIL (remitente verificado en Brevo), BREVO_SENDER_NAME (opcional).

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

type Sender = (mail: Mail) => Promise<void>

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email'

// En producción, los atajos de desarrollo (VITEST / MAIL_DRY_RUN) se ignoran: una variable mal puesta no debe
// silenciar los correos ni volcar en los registros su contenido.
const IS_PRODUCTION = process.env.NODE_ENV === 'production'

let override: Sender | undefined

/** Solo para tests: captura los correos en lugar de enviarlos. */
export function setMailer(sender: Sender | undefined): void {
  override = sender
}

async function sendWithBrevo(mail: Mail): Promise<void> {
  const key = process.env.BREVO_API_KEY
  const from = process.env.BREVO_SENDER_EMAIL
  if (!key || !from) throw new Error('Faltan BREVO_API_KEY o BREVO_SENDER_EMAIL.')
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: process.env.BREVO_SENDER_NAME || 'GymTrack', email: from },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
      htmlContent: mail.html,
    }),
    signal: AbortSignal.timeout(8000),
  })
  // Solo el código de estado: el cuerpo no se registra (podría incluir datos del destinatario).
  if (!res.ok) throw new Error(`Brevo respondió ${res.status}.`)
}

/**
 * Envía un correo. Nunca lanza: devuelve false si falló (el llamador decide qué decirle al usuario).
 * Con MAIL_DRY_RUN=1 (solo desarrollo local) escribe el correo en la consola en vez de enviarlo.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  try {
    if (override) await override(mail)
    else if (!IS_PRODUCTION && process.env.VITEST) return true // los tests nunca envían correo real
    else if (!IS_PRODUCTION && process.env.MAIL_DRY_RUN === '1') console.log(`[mail dry-run] a ${mail.to}: ${mail.subject}\n${mail.text}`)
    else await sendWithBrevo(mail)
    return true
  } catch (error) {
    console.error('No se pudo enviar el correo:', error instanceof Error ? error.message : 'error desconocido')
    return false
  }
}
