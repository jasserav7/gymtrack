// Textos de los correos (español LatAm). Solo se insertan enlaces que genera el servidor (base64url): nada del usuario.
import type { Mail } from './mailer.ts'

type Body = Omit<Mail, 'to'>

function layout(title: string, intro: string, button: string, link: string, footer: string): string {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="font-size:22px;font-weight:700;color:#059669">GymTrack</td></tr>
<tr><td style="padding-top:16px;font-size:18px;font-weight:700">${title}</td></tr>
<tr><td style="padding-top:8px;font-size:15px;line-height:1.5">${intro}</td></tr>
<tr><td style="padding:20px 0"><a href="${link}" style="display:inline-block;background:#10b981;color:#052e16;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">${button}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#52525b">Si el botón no funciona, copia este enlace en el navegador:<br><span style="word-break:break-all">${link}</span></td></tr>
<tr><td style="padding-top:16px;font-size:13px;line-height:1.5;color:#52525b">${footer}</td></tr>
</table></td></tr></table></body></html>`
}

export function resetPasswordMail(link: string): Body {
  return {
    subject: 'Restablece tu contraseña de GymTrack',
    text: `Recibimos una solicitud para restablecer la contraseña de tu cuenta de GymTrack.\n\nAbre este enlace para elegir una nueva (caduca en 30 minutos y solo sirve una vez):\n${link}\n\nSi no lo pediste, ignora este correo: tu contraseña no cambia.`,
    html: layout(
      'Restablece tu contraseña',
      'Recibimos una solicitud para restablecer la contraseña de tu cuenta. El enlace caduca en 30 minutos y solo sirve una vez.',
      'Elegir nueva contraseña',
      link,
      'Si no lo pediste, ignora este correo: tu contraseña no cambia.',
    ),
  }
}

export function verifyEmailMail(link: string): Body {
  return {
    subject: 'Confirma tu correo de GymTrack',
    text: `Confirma que este correo es tuyo para poder recuperar tu cuenta si olvidas la contraseña.\n\nAbre este enlace (caduca en 24 horas):\n${link}\n\nSi no creaste una cuenta en GymTrack, ignora este correo.`,
    html: layout(
      'Confirma tu correo',
      'Confirma que este correo es tuyo para poder recuperar tu cuenta si olvidas la contraseña.',
      'Confirmar correo',
      link,
      'El enlace caduca en 24 horas. Si no creaste una cuenta en GymTrack, ignora este correo.',
    ),
  }
}
