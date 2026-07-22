import { M0Spike } from './app/M0Spike'

// The default Vite starter screen has been replaced with the M0 accuracy
// spike harness (docs/plan.md, "Verification") since that's the gating step
// before any real V1 screens get built. Swap this back to the real app shell
// once M0 results are in.
function App() {
  return <M0Spike />
}

export default App
