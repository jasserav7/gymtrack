import { safe } from '../../server/http.ts'
import { handlePushSchedule } from '../../server/push.ts'

export const POST = safe((request) => handlePushSchedule(request))
