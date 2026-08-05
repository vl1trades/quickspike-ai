import { Button } from './Primitives'
import { staggerStyle } from './PageTransition'
import styles from './FramingGuide.module.css'

// Guided capture setup (PRD §7.1: "an on-screen framing guide tells the user
// where to place the phone... this doubles as the calibration step", and §12:
// "guide, don't lecture").
//
// Each tip carries a small diagram rather than only prose — camera placement
// is a spatial instruction, and a sentence describing an angle is harder to
// act on than a picture of it. A real live overlay on the preview is still the
// end goal; that needs the detector validating framing in real time.

interface Tip {
  title: string
  detail: string
  diagram: () => React.ReactElement
}

const TIPS: Tip[] = [
  {
    title: 'Stand side-on to the swing',
    detail:
      "Put the camera perpendicular to where the ball will travel — not behind or in front of the hitter. A ball crossing the frame gives far more to measure than one flying at the lens.",
    diagram: SideOnDiagram,
  },
  {
    title: 'Get close enough to see the ball',
    detail:
      'A ball only a few pixels wide is hard to track precisely. Aim for a distance where it is clearly visible and a few dozen pixels across.',
    diagram: DistanceDiagram,
  },
  {
    title: 'Keep the camera still',
    detail:
      'Handheld shake reads as false motion. Brace the phone against something solid, or use a stand if you have one.',
    diagram: SteadyDiagram,
  },
  {
    title: 'Avoid strong backlight',
    detail:
      "Don't shoot toward a window, gym light, or the sun — a silhouetted ball is much harder to track than one lit from the front or side.",
    diagram: LightDiagram,
  },
  {
    title: 'Film in landscape',
    detail: 'A wider field of view keeps the whole swing and the ball flight in frame.',
    diagram: LandscapeDiagram,
  },
]

export function FramingGuide({ onReady }: { onReady: () => void }) {
  return (
    <div className={styles.guide}>
      <header className={styles.header}>
        <h1 className={styles.title}>Set up the shot</h1>
        <p className={styles.subtitle}>
          Five things that decide whether the reading is trustworthy. Worth thirty seconds.
        </p>
      </header>

      <ol className={styles.list}>
        {TIPS.map((tip, index) => {
          const Diagram = tip.diagram
          return (
            <li key={tip.title} className={styles.item} style={staggerStyle(index, 70)}>
              <div className={styles.diagram} aria-hidden="true">
                <Diagram />
              </div>
              <div className={styles.copy}>
                <span className={styles.step}>{index + 1}</span>
                <h3 className={styles.itemTitle}>{tip.title}</h3>
                <p className={styles.itemDetail}>{tip.detail}</p>
              </div>
            </li>
          )
        })}
      </ol>

      <Button full onClick={onReady}>
        Got it — let's record
      </Button>
    </div>
  )
}

/* Diagrams are inline SVG using currentColor so they inherit the theme and
   need no asset pipeline or dark-mode variants. */

function SideOnDiagram() {
  return (
    <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="15" width="12" height="16" rx="2" />
      <path d="M16 23h8" strokeDasharray="2 3" opacity="0.6" />
      <circle cx="34" cy="23" r="4" />
      <path d="M40 23h18" strokeLinecap="round" />
      <path d="M54 18l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function DistanceDiagram() {
  return (
    <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="18" cy="22" r="3" opacity="0.45" />
      <circle cx="44" cy="22" r="9" />
      <path d="M25 22h8" strokeLinecap="round" strokeDasharray="2 3" opacity="0.6" />
    </svg>
  )
}

function SteadyDiagram() {
  return (
    <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="24" y="8" width="16" height="22" rx="3" />
      <path d="M32 30v8M24 38h16" strokeLinecap="round" />
      <path d="M14 14v6M50 14v6" strokeLinecap="round" opacity="0.5" />
    </svg>
  )
}

function LightDiagram() {
  return (
    <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="16" cy="22" r="6" />
      <path d="M16 10v-4M16 38v4M6 22H2M30 22h4M9 15l-3-3M23 29l3 3M23 15l3-3M9 29l-3 3" strokeLinecap="round" opacity="0.6" />
      <rect x="44" y="14" width="14" height="17" rx="2" />
      <path d="M38 22h4" strokeLinecap="round" strokeDasharray="2 3" />
    </svg>
  )
}

function LandscapeDiagram() {
  return (
    <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="10" y="12" width="44" height="22" rx="3" />
      <circle cx="32" cy="23" r="3" opacity="0.6" />
    </svg>
  )
}
