import { handleMe } from '../../server/authHandlers.ts'
import { safe } from '../../server/http.ts'

export const GET = safe(handleMe)
