import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useProfile } from '../lib/ProfileContext'
import { useStats } from '../lib/StatsContext'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPES, ATTEMPT_TYPE_LABEL } from '../lib/attemptTypes'
import { AGE_BRACKET_LABEL, type AgeBracket, type Gender } from '../lib/profileTypes'
import { BADGE_CATALOG, badgeDefinition, type BadgeGroup } from '../lib/badges'
import { updateProfile, type Profile as ProfileRow } from '../api/profiles'
import {
  addFriend,
  listFriends,
  removeFriend,
  searchProfiles,
  type FriendProfile,
} from '../api/friends'
import { BadgeTile } from '../components/BadgeTile'
import { Sheet } from '../components/Sheet'
import { Button, ChipRow, EmptyState, SectionHeader, Skeleton } from '../components/Primitives'
import { staggerStyle } from '../components/PageTransition'
import styles from './Profile.module.css'

type BadgeFilter = 'all' | BadgeGroup

const BADGE_FILTERS: { value: BadgeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'speed', label: 'Speed' },
  { value: 'streak', label: 'Streaks' },
  { value: 'volume', label: 'Volume' },
  { value: 'record', label: 'Records' },
]

export function Profile() {
  const { user, signOut } = useAuth()
  const { profile, setProfile } = useProfile()
  const { badges, bestByType, streak, totalAttempts, prCount, loading } = useStats()
  const { unit } = useSpeedUnit()

  const [badgeFilter, setBadgeFilter] = useState<BadgeFilter>('all')
  const [editOpen, setEditOpen] = useState(false)
  const [friendsOpen, setFriendsOpen] = useState(false)

  const earnedKeys = useMemo(
    () => new Map(badges.map((badge) => [badge.badge_key, badge.unlocked_at])),
    [badges],
  )

  const visibleBadges = useMemo(
    () => BADGE_CATALOG.filter((badge) => badgeFilter === 'all' || badge.group === badgeFilter),
    [badgeFilter],
  )

  // Earned first, so the trophy case leads with what's been achieved rather
  // than opening on a wall of locked tiles.
  const sortedBadges = useMemo(
    () =>
      [...visibleBadges].sort((a, b) => {
        const aEarned = earnedKeys.has(a.key) ? 0 : 1
        const bEarned = earnedKeys.has(b.key) ? 0 : 1
        return aEarned - bEarned
      }),
    [visibleBadges, earnedKeys],
  )

  const recentUnlock = badges[0] ? badgeDefinition(badges[0].badge_key) : undefined

  return (
    <div className={styles.page}>
      {/* --- identity --- */}
      <section className={styles.identity}>
        <div className={styles.avatar} aria-hidden="true">
          {profile.display_name.slice(0, 1).toUpperCase()}
        </div>
        <div className={styles.identityBody}>
          <h1 className={styles.name}>{profile.display_name}</h1>
          <p className={styles.meta}>
            {AGE_BRACKET_LABEL[profile.age_bracket]}
            {profile.school && ` · ${profile.school}`}
            {profile.club && ` · ${profile.club}`}
            {profile.city && ` · ${profile.city}`}
          </p>
        </div>
        <button type="button" className={styles.editButton} onClick={() => setEditOpen(true)}>
          Edit
        </button>
      </section>

      {/* --- headline stats --- */}
      <div className={styles.statGrid}>
        <Stat label="Attempts" value={totalAttempts} />
        <Stat label="Records" value={prCount} />
        <Stat label="Streak" value={streak.currentDays} suffix="d" />
        <Stat label="Best streak" value={streak.longestDays} suffix="d" />
      </div>

      {/* --- personal bests --- */}
      <SectionHeader title="Personal bests" />
      <div className={styles.bests}>
        {ATTEMPT_TYPES.map((type) => (
          <div key={type} className={styles.bestRow}>
            <span className={styles.bestType}>{ATTEMPT_TYPE_LABEL[type]}</span>
            {bestByType[type] === undefined ? (
              <span className={styles.bestNone}>Not recorded</span>
            ) : (
              <span className={styles.bestValue}>
                {Math.round(toDisplaySpeed(bestByType[type], unit))}
                <span className={styles.bestUnit}>{unitLabel(unit)}</span>
              </span>
            )}
          </div>
        ))}
      </div>

      {/* --- friends --- */}
      <SectionHeader title="Friends" action="Manage" onAction={() => setFriendsOpen(true)} />
      <FriendsSummary onOpen={() => setFriendsOpen(true)} />

      {/* --- trophy case --- */}
      <SectionHeader title="Trophy case" />
      {recentUnlock && (
        <p className={styles.recentUnlock}>
          Most recent: <strong>{recentUnlock.name}</strong>
        </p>
      )}
      <div className={styles.badgeFilters}>
        <ChipRow
          options={BADGE_FILTERS}
          value={badgeFilter}
          onChange={setBadgeFilter}
          label="Badge category"
        />
      </div>

      {loading ? (
        <div className={styles.badgeGrid}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} height={92} radius={14} />
          ))}
        </div>
      ) : (
        <div className={styles.badgeGrid}>
          {sortedBadges.map((badge, index) => (
            <BadgeTile
              key={badge.key}
              badge={badge}
              unlocked={earnedKeys.has(badge.key)}
              unlockedAt={earnedKeys.get(badge.key)}
              style={staggerStyle(index, 25)}
            />
          ))}
        </div>
      )}

      <p className={styles.badgeCount}>
        {earnedKeys.size} of {BADGE_CATALOG.length} unlocked
      </p>

      {/* --- account --- */}
      <SectionHeader title="Account" />
      <div className={styles.accountCard}>
        <div className={styles.accountRow}>
          <span className={styles.accountLabel}>Signed in as</span>
          <span className={styles.accountValue}>{user?.email}</span>
        </div>
        <Button variant="danger" full onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>

      <EditProfileSheet open={editOpen} onClose={() => setEditOpen(false)} onSaved={setProfile} />
      <FriendsSheet open={friendsOpen} onClose={() => setFriendsOpen(false)} />
    </div>
  )
}


function Stat({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>
        {value}
        {suffix && <span className={styles.statSuffix}>{suffix}</span>}
      </span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  )
}

// --- friends -------------------------------------------------------------

function FriendsSummary({ onOpen }: { onOpen: () => void }) {
  const [friends, setFriends] = useState<FriendProfile[] | null>(null)

  useEffect(() => {
    listFriends()
      .then(setFriends)
      .catch(() => setFriends([]))
  }, [])

  if (friends === null) return <Skeleton height={64} radius={16} />

  if (friends.length === 0) {
    return (
      <EmptyState
        title="No friends added"
        body="Add people to unlock the Friends leaderboard — it's the board that stays interesting when the global one is out of reach."
        action={<Button onClick={onOpen}>Find friends</Button>}
      />
    )
  }

  return (
    <button type="button" className={styles.friendsSummary} onClick={onOpen}>
      <div className={styles.friendAvatars}>
        {friends.slice(0, 5).map((friend) => (
          <span key={friend.id} className={styles.friendAvatar}>
            {friend.display_name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </div>
      <span className={styles.friendsCount}>
        {friends.length} friend{friends.length === 1 ? '' : 's'}
      </span>
      <span className={styles.friendsArrow} aria-hidden="true">
        →
      </span>
    </button>
  )
}

function FriendsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const [friends, setFriends] = useState<FriendProfile[]>([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FriendProfile[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const reload = () => {
    listFriends()
      .then(setFriends)
      .catch(() => setFriends([]))
  }

  useEffect(() => {
    if (open) reload()
  }, [open])

  // Debounced so typing a name doesn't fire a query per keystroke.
  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      const exclude = [user?.id, ...friends.map((f) => f.id)].filter(Boolean) as string[]
      searchProfiles(query, exclude)
        .then(setResults)
        .catch(() => setResults([]))
    }, 280)
    return () => clearTimeout(timer)
  }, [query, open, friends, user?.id])

  const handleAdd = async (friend: FriendProfile) => {
    if (!user) return
    setBusy(true)
    setNote(null)
    try {
      await addFriend(user.id, friend.id)
      setQuery('')
      setResults([])
      reload()
      setNote(`Added ${friend.display_name}.`)
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not add that person')
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (friend: FriendProfile) => {
    setBusy(true)
    setNote(null)
    try {
      await removeFriend(friend.id)
      reload()
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not remove that person')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Friends">
      <input
        className={styles.search}
        type="search"
        placeholder="Search by display name…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {note && <p className={styles.note}>{note}</p>}

      {results.length > 0 && (
        <>
          <h3 className={styles.sheetHeading}>Results</h3>
          <ul className={styles.friendList}>
            {results.map((person) => (
              <li key={person.id} className={styles.friendRow}>
                <span className={styles.friendAvatar}>
                  {person.display_name.slice(0, 1).toUpperCase()}
                </span>
                <span className={styles.friendInfo}>
                  <span className={styles.friendName}>{person.display_name}</span>
                  <span className={styles.friendMeta}>
                    {person.school || person.club || person.city || 'No club listed'}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.friendAction}
                  onClick={() => handleAdd(person)}
                  disabled={busy}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className={styles.sheetHeading}>Your friends</h3>
      {friends.length === 0 ? (
        <p className={styles.sheetEmpty}>
          Nobody yet. Search a display name above, or send someone a challenge link from a result —
          both get people onto your board.
        </p>
      ) : (
        <ul className={styles.friendList}>
          {friends.map((friend) => (
            <li key={friend.id} className={styles.friendRow}>
              <span className={styles.friendAvatar}>
                {friend.display_name.slice(0, 1).toUpperCase()}
              </span>
              <span className={styles.friendInfo}>
                <span className={styles.friendName}>{friend.display_name}</span>
                <span className={styles.friendMeta}>
                  {friend.school || friend.club || friend.city || 'No club listed'}
                </span>
              </span>
              <button
                type="button"
                className={`${styles.friendAction} ${styles.friendRemove}`}
                onClick={() => handleRemove(friend)}
                disabled={busy}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

// --- profile editing -----------------------------------------------------

function EditProfileSheet({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: (profile: ProfileRow) => void
}) {
  const { user } = useAuth()
  const { profile } = useProfile()
  const [displayName, setDisplayName] = useState(profile.display_name)
  const [school, setSchool] = useState(profile.school ?? '')
  const [club, setClub] = useState(profile.club ?? '')
  const [city, setCity] = useState(profile.city ?? '')
  const [ageBracket, setAgeBracket] = useState<AgeBracket>(profile.age_bracket)
  const [gender, setGender] = useState<Gender>(profile.gender)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Re-seed the form whenever the sheet opens, so a cancelled edit doesn't
  // leave stale values behind the next time it's opened.
  useEffect(() => {
    if (!open) return
    setDisplayName(profile.display_name)
    setSchool(profile.school ?? '')
    setClub(profile.club ?? '')
    setCity(profile.city ?? '')
    setAgeBracket(profile.age_bracket)
    setGender(profile.gender)
    setError(null)
  }, [open, profile])

  const handleSave = async () => {
    if (!user) return
    if (!displayName.trim()) {
      setError('A display name is required — it is what shows on leaderboards.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await updateProfile(user.id, {
        displayName: displayName.trim(),
        school,
        club,
        city,
        ageBracket,
        gender,
      })
      onSaved(updated)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Edit profile">
      <div className={styles.form}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Display name</span>
          <input
            className={styles.input}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </label>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Age bracket</span>
            <select
              className={styles.input}
              value={ageBracket}
              onChange={(e) => setAgeBracket(e.target.value as AgeBracket)}
            >
              <option value="youth">Youth</option>
              <option value="high_school">High school</option>
              <option value="adult">Adult</option>
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Gender</span>
            <select
              className={styles.input}
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
            >
              <option value="unspecified">Unspecified</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
        </div>

        <p className={styles.fieldNote}>
          These two decide which leaderboard bracket you're ranked in, so a beginner is never ranked
          straight against adult-elite numbers.
        </p>

        <label className={styles.field}>
          <span className={styles.fieldLabel}>School</span>
          <input className={styles.input} value={school} onChange={(e) => setSchool(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Club</span>
          <input className={styles.input} value={club} onChange={(e) => setClub(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>City</span>
          <input className={styles.input} value={city} onChange={(e) => setCity(e.target.value)} />
        </label>

        <p className={styles.fieldNote}>
          Filling these in unlocks the matching leaderboard boards. Leave one blank and that board
          stays hidden.
        </p>

        {error && <p className={styles.error}>{error}</p>}

        <Button full onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save profile'}
        </Button>
      </div>
    </Sheet>
  )
}
