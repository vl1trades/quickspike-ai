// Guided capture setup (PRD §7.1: "an on-screen framing guide tells the user
// where to place the phone... this doubles as the calibration step"). This
// is copy-only for now — a real overlay (e.g. drawing the recommended camera
// position on top of the live preview) is a further refinement once there's
// an automated detector to validate framing against in real time.

const TIPS: { title: string; detail: string }[] = [
  {
    title: 'Stand side-on to the swing',
    detail:
      "Position the camera perpendicular to the direction the ball will travel — not behind or in front of the hitter. If the ball moves mostly toward/away from the camera instead of across the frame, there's much less pixel displacement to measure speed from.",
  },
  {
    title: 'Get close enough that the ball is a real size on screen',
    detail:
      'A volleyball that only takes up a few pixels is hard to track precisely. Aim for a distance where the ball is clearly visible and at least a few dozen pixels across at its recorded resolution.',
  },
  {
    title: 'Keep the camera still',
    detail:
      'Handheld shake reads as false motion. Brace the phone against something solid or use a stand/tripod if you have one.',
  },
  {
    title: 'Avoid strong backlight',
    detail:
      "Don't point the camera toward a bright window, gym light, or the sun — a silhouetted ball is much harder to track than one lit from the front or side.",
  },
  {
    title: 'Landscape orientation',
    detail: 'Wider field of view makes it easier to keep the whole swing and ball flight in frame.',
  },
]

export function FramingGuide({ onReady }: { onReady: () => void }) {
  return (
    <div>
      <h2>Before you record</h2>
      <ul style={{ paddingLeft: 20 }}>
        {TIPS.map((tip) => (
          <li key={tip.title} style={{ marginBottom: 12 }}>
            <strong>{tip.title}</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>{tip.detail}</p>
          </li>
        ))}
      </ul>
      <button
        onClick={onReady}
        style={{
          background: 'var(--accent)',
          color: 'var(--accent-ink)',
          border: 'none',
          borderRadius: 10,
          padding: '12px 24px',
          fontSize: 15,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Got it, let's record
      </button>
    </div>
  )
}
