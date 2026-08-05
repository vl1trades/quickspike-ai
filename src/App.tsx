import { Navigate, Route, Routes } from 'react-router-dom'
import { SignIn } from './app/SignIn'
import { SignUp } from './app/SignUp'
import { Onboarding } from './app/Onboarding'
import { Home } from './app/Home'
import { Record } from './app/Record'
import { Result } from './app/Result'
import { Progress } from './app/Progress'
import { Leaderboard } from './app/Leaderboard'
import { Profile } from './app/Profile'
import { Challenge } from './app/Challenge'
import { M0Spike } from './app/M0Spike'
import { RequireAuth } from './components/RequireAuth'
import { RequireProfile } from './components/RequireProfile'
import { AppShell } from './components/AppShell'

function App() {
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      {/* Public by design: a challenge link is the invite half of the growth
          loop (PRD §7.5), so it has to open for someone who doesn't have an
          account yet. It reads through the get-challenge Edge Function rather
          than the RLS-protected attempts table. */}
      <Route path="/challenge/:attemptId" element={<Challenge />} />
      {/* Kept reachable for further device/radar-gun testing (docs/m0-test-protocol.md). */}
      <Route path="/m0-spike" element={<M0Spike />} />

      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<Onboarding />} />

        <Route element={<RequireProfile />}>
          <Route element={<AppShell />}>
            <Route path="/home" element={<Home />} />
            <Route path="/record" element={<Record />} />
            <Route path="/result/:attemptId" element={<Result />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
            <Route path="/profile" element={<Profile />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  )
}

export default App
