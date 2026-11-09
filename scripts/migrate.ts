// Aplica las migraciones pendientes a la base de DATABASE_URL:  npm run db:migrate
import { getDb } from '../server/db.ts'
import { migrate } from '../server/migrations.ts'

const applied = await migrate(getDb())
console.log(applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'La base ya está al día.')
