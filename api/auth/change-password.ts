import { handleChangePassword } from '../../server/authHandlers.ts'
import { safe } from '../../server/http.ts'

export const POST = safe(handleChangePassword)
