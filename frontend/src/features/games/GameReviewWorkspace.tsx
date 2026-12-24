// The Game Review once its data has loaded: board, moves, summary, and findings. Moved from
// GameReview.tsx.
import { useMemo, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import styles from './GameReview.module.css'
import { ChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { CoachPanel } from './CoachPanel'
import { coachCard } from './coach'
import { type AnalysisPerspective } from './analysis'
import { gameKey } from './gameRef'
import { type GameReview as Review, type JudgedMove, type ReviewSide, type Severity } from './reviewData'
import { GameReviewOpening, type BoardMark } from './GameReviewOpening'
import { formatVariation, moveLabel, SEVERITY_TEXT } from './reviewText'
import { lineEvaluation, resolveLine, type LineView } from './reviewLines'
import { ReviewHeader, SideSummary, SideTabs } from './GameReviewSummary'
import { GameEvaluationBar, MoveList } from './GameReviewMoves'
import { FindingCard, LineMoves } from './GameReviewFinding'

/** The loaded review: the board with its evaluation bar, the move list, the side tabs and summary, and the findings. */
export function ReviewWorkspace({
  review,
  index,
  onIndexChange,
  flipped,
  onFlip,
  focusedPly,
  onViewFinding,
  onSelectSide,
  boardPanel,
  onSessionFailure,
  analysisPanel,
  analysisLocked,
  onAnalyze,
}: {
  review: Review
  index: number
  onIndexChange: (index: number) => void
  flipped: boolean
  onFlip: () => void
  focusedPly: number | null
  onViewFinding: (move: JudgedMove) => void
  onSelectSide: (side: ReviewSide) => void
  boardPanel: RefObject<HTMLDivElement | null>
  onSessionFailure: (failure: 'not_connected') => void
  analysisPanel: ReactNode
  analysisLocked: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
}) {
  const [lineView, setLineView] = useState<LineView | null>(null)
  // A position shown from the opening panel, with one move marked and one arrow.
  const [mark, setMark] = useState<BoardMark | null>(null)
  const [theoryPly, setTheoryPly] = useState<number | null>(null)
  const { game, plies, selected } = review
  const baseOrientation: BoardOrientation = selected?.analyzedColor ?? game.ownerColor
  const orientation: BoardOrientation = flipped
    ? (baseOrientation === 'white' ? 'black' : 'white')
    : baseOrientation
  const judgedByPly = useMemo(
    () => new Map((selected?.moves ?? []).map((move) => [move.ply, move])),
    [selected],
  )
  const findings = (selected?.moves ?? []).filter((move) => move.label !== 'none')
  // Opponent Moves judges the other side's moves, so the captions name the opponent.
  const ownMoves = selected?.side === 'my_moves'
  const focused = focusedPly === null ? null : judgedByPly.get(focusedPly) ?? null
  const lineFinding = lineView === null ? null : judgedByPly.get(lineView.ply) ?? null
  const line = lineView !== null && lineFinding !== null ? resolveLine(lineView, lineFinding, plies) : null
  const showingMark = line === null && mark !== null && index === mark.index
  const showingFinding = line === null && !showingMark && focused !== null && index === focused.ply

  const lastPly = index === 0 ? null : plies[index - 1]
  let fen = index === 0 ? review.initialFen : plies[index - 1].fen
  let highlight: string | null = lastPly?.uci ?? null
  let arrow: string | null = null
  let positionText = lastPly === null ? 'Starting position.' : `Position after ${moveLabel(lastPly.ply, lastPly.san)}.`
  if (line !== null) {
    const { step } = line.view
    fen = line.fens[step]
    highlight = step === 0 ? null : line.moves[step - 1]
    arrow = step === 0 ? line.moves[0] : null
    positionText = step === 0
      ? `Engine line, not played in the game: starts from the position ${line.view.source === 'best' ? 'before' : 'after'} ${moveLabel(line.finding.ply, line.finding.san)}.`
      : `Engine line, not played in the game: ${formatVariation(line.firstPly, line.line.pvSan.slice(0, step))}.`
  } else if (showingMark && mark) {
    highlight = mark.highlight
    arrow = mark.arrow
    positionText = mark.caption
  } else if (showingFinding && focused) {
    positionText = `Position after ${ownMoves ? 'your' : 'your opponent’s'} ${SEVERITY_TEXT[focused.label as Exclude<Severity, 'none'>].toLowerCase()} ${moveLabel(focused.ply, focused.san)}. Best was ${moveLabel(focused.ply, focused.bestMoveSan ?? focused.bestMove)}.`
  }

  const goTo = (next: number) => {
    setLineView(null)
    setMark(null)
    onIndexChange(Math.max(0, Math.min(plies.length, next)))
  }
  const stepTo = (next: number) => {
    if (line === null) return
    setLineView({ ...line.view, step: Math.max(0, Math.min(line.moves.length, next)) })
  }
  const openLine = (finding: JudgedMove, source: LineView['source'], step: number) => {
    onViewFinding(finding)
    setLineView({ ply: finding.ply, source, step })
    boardPanel.current?.focus()
  }
  const viewFinding = (finding: JudgedMove) => {
    setLineView(null)
    onViewFinding(finding)
    boardPanel.current?.focus()
  }

  const position = line === null ? index : line.view.step
  const last = line === null ? plies.length : line.moves.length
  const move = line === null ? goTo : stepTo
  const onBoardKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(position - 1),
      ArrowRight: () => move(position + 1),
      Home: () => move(0),
      End: () => move(last),
      Escape: () => setLineView(null),
    }
    const action = keys[event.key]
    if (action) {
      event.preventDefault()
      action()
    }
  }

  return (
    <div className={styles.review}>
      <ReviewHeader review={review} />
      {analysisPanel}

      {plies.length === 0 ? (
        <section className={styles.notice}>
          <h2>Moves are not available for this game</h2>
          <p>Only standard chess games can be replayed and analyzed. This game stays in your catalog.</p>
        </section>
      ) : (
        <div className={styles.workspace}>
          <section className={styles.boardColumn} aria-label="Board">
            {line !== null && (
              <div className={styles.lineBanner} role="status">
                <p>
                  <strong>{line.view.source === 'best' ? 'Best line' : 'After your move'}</strong>
                  {' · '}engine line, not played in the game
                </p>
                <LineMoves
                  firstPly={line.firstPly}
                  sans={line.line.pvSan.slice(0, line.moves.length)}
                  step={line.view.step}
                  onSelect={stepTo}
                  label={line.view.source === 'best' ? 'Best line moves' : 'Reply line moves'}
                />
                <button type="button" className={styles.secondaryButton} onClick={() => setLineView(null)}>
                  Back to the Game
                </button>
              </div>
            )}
            <div
              ref={boardPanel}
              className={styles.boardPanel}
              data-active-board
              tabIndex={0}
              onKeyDown={onBoardKey}
              aria-label="Board navigation. Use the arrow keys, Home, and End to move through the game or the shown engine line."
            >
              <GameEvaluationBar
                review={review}
                index={index}
                orientation={orientation}
                override={line === null ? null : lineEvaluation(line)}
              />
              <ChessBoard
                fen={fen}
                orientation={orientation}
                label={`${positionText} ${orientation === 'white' ? 'White' : 'Black'} at the bottom.`}
                highlight={highlight}
                arrow={arrow}
              />
            </div>
            <p className={styles.positionText} aria-live="polite">{positionText}</p>
            {showingFinding && focused && (
              <div className={styles.findingCaption}>
                <p>
                  {ownMoves ? 'You' : 'Your opponent'} played <span className={styles.notation}>{moveLabel(focused.ply, focused.san)}</span>
                  {' · '}{SEVERITY_TEXT[focused.label as Exclude<Severity, 'none'>]}
                  {' · '}{(focused.loss / 20).toFixed(1)} pts lost
                </p>
                <div className={styles.captionActions}>
                  <button type="button" className={styles.primaryButton} onClick={() => openLine(focused, 'best', 1)}>
                    Show Best Move: {moveLabel(focused.ply, focused.bestMoveSan ?? focused.bestMove)}
                  </button>
                  {focused.after[0] && focused.after[0].pvSan.length > 0 && (
                    <button type="button" className={styles.secondaryButton} onClick={() => openLine(focused, 'reply', 1)}>
                      {ownMoves ? 'Show Their Best Reply' : 'Show Your Best Reply'}
                    </button>
                  )}
                </div>
                <CoachPanel
                  key={focused.ply}
                  card={coachCard(focused, plies, ownMoves)}
                />
              </div>
            )}
            <div className={styles.boardControls} role="group" aria-label={line === null ? 'Move navigation' : 'Engine line navigation'}>
              <button type="button" onClick={() => move(0)} disabled={position === 0} aria-label={line === null ? 'First position' : 'Start of the line'}>|&lt;</button>
              <button type="button" onClick={() => move(position - 1)} disabled={position === 0} aria-label={line === null ? 'Previous move' : 'Previous line move'}>&lt;</button>
              <button type="button" onClick={() => move(position + 1)} disabled={position === last} aria-label={line === null ? 'Next move' : 'Next line move'}>&gt;</button>
              <button type="button" onClick={() => move(last)} disabled={position === last} aria-label={line === null ? 'Last position' : 'End of the line'}>&gt;|</button>
              <button type="button" className={styles.flipButton} onClick={onFlip}>Flip Board</button>
            </div>
            <p className={styles.orientation}>
              {orientation === 'white' ? 'White' : 'Black'} at the bottom
            </p>
          </section>

          <section className={styles.movesColumn} aria-label="Moves">
            <h2>Moves</h2>
            <GameReviewOpening
              key={gameKey(game)}
              review={review}
              index={index}
              onShowOnBoard={(next) => {
                setLineView(null)
                onIndexChange(next.index)
                setMark(next)
                boardPanel.current?.focus()
              }}
              onLeftTheory={setTheoryPly}
              onSessionFailure={onSessionFailure}
            />
            <MoveList
              plies={plies}
              index={line === null ? index : -1}
              judgedByPly={judgedByPly}
              phases={review.phases}
              theoryPly={theoryPly}
              onSelect={goTo}
            />
          </section>

          <section className={styles.analysisColumn} aria-label="Analysis">
            <SideTabs
              review={review}
              locked={analysisLocked}
              onSelect={(next) => {
                setLineView(null)
                onSelectSide(next)
              }}
              onAnalyze={onAnalyze}
            />
            {selected === null ? (
              <div className={styles.emptyAnalysis}>
                <h2>Not analyzed yet</h2>
                <p>Analyze this game with Stockfish to see statistics, every inaccuracy, mistake, and blunder, and the engine’s better moves.</p>
              </div>
            ) : (
              <>
                <SideSummary review={review} />
                <h2 className={styles.findingsTitle}>
                  Findings <span className={styles.count}>{findings.length}</span>
                </h2>
                {findings.length === 0 ? (
                  <p className={styles.emptyFindings}>No inaccuracies, mistakes, or blunders in these moves.</p>
                ) : (
                  <ol className={styles.findings}>
                    {findings.map((finding) => (
                      <FindingCard
                        key={finding.ply}
                        finding={finding}
                        selected={(showingFinding && focused?.ply === finding.ply) || line?.finding.ply === finding.ply}
                        activeLine={line?.finding.ply === finding.ply ? line.view : null}
                        onView={() => viewFinding(finding)}
                        onOpenLine={(source, step) => openLine(finding, source, step)}
                      />
                    ))}
                  </ol>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
