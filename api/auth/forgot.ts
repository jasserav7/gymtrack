import { handleForgotPassword } from '../../server/accountEmail.ts'
import { safe } from '../../server/http.ts'

export const POST = safe(handleForgotPassword)
