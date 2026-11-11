import { handleUsdaSearch } from '../../server/usda.ts'
import { safe } from '../../server/http.ts'

export const GET = safe(handleUsdaSearch)
