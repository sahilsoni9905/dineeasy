import '@fontsource-variable/fraunces'
import '@fontsource-variable/plus-jakarta-sans'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { RequireRole } from './components/RequireRole'
import './index.css'
import { AuthProvider } from './lib/auth'
import Admin from './pages/Admin'
import ChangePassword from './pages/ChangePassword'
import Home from './pages/Home'
import Login from './pages/Login'
import Menu from './pages/Menu'
import Panel from './pages/Panel'
import PublicBill from './pages/PublicBill'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/t/:token" element={<Menu />} />
        <Route path="/b/:token" element={<PublicBill />} />
        <Route path="/panel" element={<RequireRole roles={['owner', 'staff']}><Panel /></RequireRole>} />
        <Route path="/admin" element={<RequireRole roles={['super_admin']}><Admin /></RequireRole>} />
        <Route path="/login" element={<Login />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="*" element={<Home />} />
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
