import { safe } from '../server/http.ts'
import { handleSync } from '../server/syncHandler.ts'

export const POST = safe(handleSync)
