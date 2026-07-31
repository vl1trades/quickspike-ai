import { Navigate, Route, Routes } from 'react-router-dom'
import { SignIn } from './app/SignIn'
import { SignUp } from './app/SignUp'
import { Onboarding } from './app/Onboarding'
import { Record } from './app/Record'
import { Result } from './app/Result'
import { Progress } from './app/Progress'
import { Leaderboard } from './app/Leaderboard'
import { M0Spike } from './app/M0Spike'
import { RequireAuth } from './components/RequireAuth'
import { RequireProfile } from './components/RequireProfile'
import { AppShell } from './components/AppShell'

function App() {
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      {/* Kept reachable for further device/radar-gun testing (docs/m0-test-protocol.md). */}
      <Route path="/m0-spike" element={<M0Spike />} />

      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<Onboarding />} />

        <Route element={<RequireProfile />}>
          <Route element={<AppShell />}>
            <Route path="/record" element={<Record />} />
            <Route path="/result/:attemptId" element={<Result />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/record" replace />} />
    </Routes>
  )
}

export default App
