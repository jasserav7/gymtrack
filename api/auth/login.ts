import { handleLogin } from '../../server/authHandlers.ts'
import { safe } from '../../server/http.ts'

export const POST = safe(handleLogin)
