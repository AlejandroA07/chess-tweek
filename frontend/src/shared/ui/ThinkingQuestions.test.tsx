import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { QUESTION_COUNT, QUESTION_GROUPS } from './questionGroups'
import { ThinkingQuestions } from './ThinkingQuestions'

const box = () => screen.getByRole('region', { name: 'Questions before you move' })
const fold = (name: string) => screen.getByRole('button', { name })

describe('ThinkingQuestions', () => {
  beforeEach(() => window.localStorage.clear())

  it('lists every question in its group, to read and not to tick', () => {
    render(<ThinkingQuestions />)
    expect(within(box()).getAllByRole('listitem')).toHaveLength(QUESTION_COUNT)
    for (const group of QUESTION_GROUPS) {
      expect(within(screen.getByRole('region', { name: group.title })).getAllByRole('listitem').map((item) => item.textContent))
        .toEqual(group.questions)
    }
    expect(within(box()).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('folds the box or one group, and remembers both for the next board', () => {
    const first = render(<ThinkingQuestions />)
    fireEvent.click(fold('Safety'))
    expect(fold('Safety')).toHaveAttribute('aria-expanded', 'false')
    expect(within(screen.getByRole('region', { name: 'Safety' })).queryByRole('listitem')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Candidates' })).getAllByRole('listitem')).not.toHaveLength(0)
    fireEvent.click(fold('Questions before you move'))
    expect(within(box()).queryByRole('listitem')).not.toBeInTheDocument()
    first.unmount()

    render(<ThinkingQuestions />)
    expect(fold('Questions before you move')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(fold('Questions before you move'))
    expect(fold('Safety')).toHaveAttribute('aria-expanded', 'false')
    expect(fold('Candidates')).toHaveAttribute('aria-expanded', 'true')
  })
})
