import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthGate } from './auth/AuthGate.tsx'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { SyncProvider } from './sync/SyncProvider.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <AuthGate>
        <SyncProvider>
          <App />
        </SyncProvider>
      </AuthGate>
    </AuthProvider>
  </StrictMode>,
)
