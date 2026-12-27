import { Link } from 'react-router'
import { queryView } from '../../shared/api/queryView'
import panelStyles from '../../shared/ui/Panel.module.css'
import { routePath } from '../../shared/ui/routePath'
import { MY_OPENINGS } from './openingsRoutes'
import { repertoireHref, trainHref, type RepertoireSummary, type TrainTarget } from './repertoireApi'
import { colorName, NO_OPENING, repertoireLabel } from './repertoireText'
import type { OpeningCard } from './savedOpenings'
import type { RepertoireLibraryData } from './useRepertoires'
import styles from './Openings.module.css'
import own from './Repertoires.module.css'

/**
 * The list beside the board: the owner's openings by name, each opening to its repertoires, and the
 * repertoires without an opening. It shows nothing while there are neither openings nor repertoires.
 */
export function RepertoireLibrary({ library, open, onOpen, training = null }: {
  library: RepertoireLibraryData
  /** The key of the open section, or null. */
  open: string | null
  onOpen: (key: string | null) => void
  /** What the board trains now. */
  training?: TrainTarget | null
}) {
  const { saved, query } = library
  const cards = queryView(saved.query, false)
  const list = queryView(query, false)
  if (cards.kind === 'error' || list.kind === 'error') {
    return <div className={panelStyles.notice} role="alert">
      <p>Your openings and repertoires could not be loaded.</p>
      <button type="button" onClick={() => {
        void saved.query.refetch()
        void query.refetch()
      }}>Try again</button>
    </div>
  }
  if (cards.kind === 'loading' || list.kind === 'loading') return <p role="status">Loading your openings…</p>
  const { repertoires } = list.data
  if (cards.data.length === 0 && repertoires.length === 0) return null
  const connected = new Set(cards.data.flatMap((card) => card.repertoires))
  const unconnected = repertoires.filter((repertoire) => !connected.has(repertoire.id))
  const connect = (id: number, key: string) => saved.change((all) => all.map((card) =>
    card.key === key && !card.repertoires.includes(id) ? { ...card, repertoires: [...card.repertoires, id] } : card))

  return <section className={panelStyles.panel} aria-labelledby="library-title">
    <h2 id="library-title">Your openings</h2>
    {saved.error !== null && <p role="alert">{saved.error}</p>}
    {cards.data.length === 0 && <p className={panelStyles.muted}>
      No openings yet. Add one in <Link className={styles.studyLink} to={routePath(MY_OPENINGS)}>My Openings</Link> to connect your repertoires to it.
    </p>}
    <ul className={own.library}>
      {cards.data.map((card) => <Section key={card.key} id={card.key} title={card.name}
        repertoires={card.repertoires.flatMap((id) => repertoires.filter((repertoire) => repertoire.id === id))}
        open={open} onOpen={onOpen} training={training} />)}
      {unconnected.length > 0 && <Section id={NO_OPENING} title="No opening chosen" repertoires={unconnected}
        open={open} onOpen={onOpen} training={training} connect={{ cards: cards.data, onConnect: connect }} />}
    </ul>
  </section>
}

function Section({ id, title, repertoires, open, onOpen, training, connect }: {
  /** The opening's key, or {@link NO_OPENING}. */
  id: string
  title: string
  repertoires: RepertoireSummary[]
  open: string | null
  onOpen: (key: string | null) => void
  training: TrainTarget | null
  connect?: { cards: OpeningCard[]; onConnect: (id: number, key: string) => void }
}) {
  const expanded = open === id
  return <li>
    <div className={own.libraryRow}>
      <button type="button" className={own.libraryName} aria-expanded={expanded} onClick={() => onOpen(expanded ? null : id)}>{title}</button>
      {id !== NO_OPENING && repertoires.length > 0 && <Link className={own.train} to={routePath(trainHref({ kind: 'opening', key: id }))}
        aria-label={`Train all repertoires of ${title}`}
        aria-current={training?.kind === 'opening' && training.key === id ? 'page' : undefined}>Train all</Link>}
    </div>
    {expanded && repertoires.length === 0 && <p className={panelStyles.muted}>No repertoires connected yet.</p>}
    {expanded && repertoires.length > 0 && <ul className={own.libraryRepertoires} aria-label={`Repertoires: ${title}`}>
      {repertoires.map((repertoire) => {
        const label = repertoireLabel(repertoire)
        return <li key={repertoire.id}>
          <span className={own.repertoireName}>{label} <span className={panelStyles.muted}>{colorName(repertoire.color)}</span></span>
          <Link className={own.train} to={routePath(trainHref({ kind: 'repertoire', id: repertoire.id }))} aria-label={`Train ${label}`}
            aria-current={training?.kind === 'repertoire' && training.id === repertoire.id ? 'page' : undefined}>Train</Link>
          <Link className={styles.studyLink} to={routePath(repertoireHref(repertoire.id))} aria-label={`Edit ${label}`}>Edit</Link>
          {connect !== undefined && connect.cards.length > 0 && <select className={own.connect} aria-label={`Connect ${label} to an opening`} value=""
            onChange={(event) => connect.onConnect(repertoire.id, event.target.value)}>
            <option value="" disabled>Connect to an opening…</option>
            {connect.cards.map((card) => <option key={card.key} value={card.key}>{card.name}</option>)}
          </select>}
        </li>
      })}
    </ul>}
  </li>
}
