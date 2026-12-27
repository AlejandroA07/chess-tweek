// The owner's opening cards (docs/specs/my-openings.md), saved with the local account. Apart from
// the page, so Puzzles and the dashboards read them without loading its screen.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CardVariationBody, OpeningCardBody, OpeningCardsResponse } from '../../shared/api/apiTypes'
import { queryKeys } from '../../shared/api/queryKeys'
import { useReadFailure } from '../../shared/api/useReadFailure'
import { ExplorerRequestError, read, requireResponse } from './explorerNotes'

export type SavedVariation = CardVariationBody
export type OpeningCard = OpeningCardBody

type SessionFailure = 'not_connected' | 'session_unavailable'

const CARDS_URL = '/api/openings/cards'
/** The server's limits (OpeningCards). */
const MAX_CARDS = 100
const MAX_VARIATIONS = 100

export async function loadCards(signal?: AbortSignal): Promise<OpeningCard[]> {
  return (await read(CARDS_URL, signal) as OpeningCardsResponse).cards
}

async function saveCards(cards: OpeningCard[]) {
  await requireResponse(await fetch(CARDS_URL, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cards }),
  }))
}

/** The cards with an opening added; the same list when it is there or there is no room. */
export function withOpening(cards: OpeningCard[], opening: SavedVariation): OpeningCard[] {
  if (cards.length >= MAX_CARDS || cards.some((card) => card.key === opening.key)) return cards
  return [...cards, { key: opening.key, name: opening.name, variations: [] }]
}

/** The cards with a variation on an opening's card, which is added first when it is missing. */
export function withVariation(cards: OpeningCard[], opening: SavedVariation, variation: SavedVariation): OpeningCard[] {
  const next = withOpening(cards, opening)
  const card = next.find((entry) => entry.key === opening.key)
  if (card === undefined || card.variations.length >= MAX_VARIATIONS || card.variations.some((entry) => entry.key === variation.key)) {
    return cards
  }
  const variations = [...card.variations, { key: variation.key, name: variation.name }]
  return next.map((entry) => entry === card ? { ...card, variations } : entry)
}

function reportLostSession(error: unknown, onSessionFailure: (failure: SessionFailure) => void) {
  if (!(error instanceof ExplorerRequestError)) return
  const { kind } = error.failure
  if (kind === 'not_connected' || kind === 'session_unavailable') onSessionFailure(kind)
}

const ignoreFailure = () => {}

/**
 * The account's cards and how to change them. A change shows at once and is saved in the order it
 * was made; when a save fails, the cards are read again, so the page never shows an unsaved one.
 */
export function useSavedOpenings(onSessionFailure: (failure: SessionFailure) => void) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.openingCards, queryFn: ({ signal }) => loadCards(signal) })
  useReadFailure(query, reportLostSession, onSessionFailure, ignoreFailure)
  const [error, setError] = useState<string | null>(null)
  const { mutate } = useMutation({
    mutationFn: saveCards,
    scope: { id: 'opening-cards' },
    onError: (failure) => {
      setError('Your change could not be saved. Try again.')
      reportLostSession(failure, onSessionFailure)
      void queryClient.invalidateQueries({ queryKey: queryKeys.openingCards })
    },
  })
  const change = (update: (cards: OpeningCard[]) => OpeningCard[]) => {
    const cards = queryClient.getQueryData<OpeningCard[]>(queryKeys.openingCards)
    if (cards === undefined) return
    const next = update(cards)
    if (next === cards) {
      setError(`My Openings is full: it holds ${MAX_CARDS} openings with ${MAX_VARIATIONS} variations each.`)
      return
    }
    setError(null)
    // A read already under way would bring back the cards from before this change.
    void queryClient.cancelQueries({ queryKey: queryKeys.openingCards })
    queryClient.setQueryData(queryKeys.openingCards, next)
    mutate(next)
  }
  return { query, error, change }
}

/** The My Openings status line of the dashboards. */
export function savedOpeningsText(cards: readonly OpeningCard[]) {
  if (cards.length === 0) return 'No openings added yet'
  return cards.length === 1 ? '1 opening' : `${cards.length} openings`
}
