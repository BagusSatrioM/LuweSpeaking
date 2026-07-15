import { BrowserRouter, Routes, Route } from 'react-router-dom'
import HomePage from './pages/HomePage'
import DebatePage from './pages/DebatePage'
import SpeakingPage from './pages/SpeakingPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/debate" element={<DebatePage />} />
        <Route path="/speaking" element={<SpeakingPage />} />
      </Routes>
    </BrowserRouter>
  )
}
