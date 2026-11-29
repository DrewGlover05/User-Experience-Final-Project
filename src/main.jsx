import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { BookingProvider } from './context/BookingContext'
import { CineBuddyProvider } from './cinebuddy/CineBuddyContext'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <BookingProvider>
        <CineBuddyProvider>
          <App />
        </CineBuddyProvider>
      </BookingProvider>
    </BrowserRouter>
  </StrictMode>,
)
