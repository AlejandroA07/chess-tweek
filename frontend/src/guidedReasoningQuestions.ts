/**
 * The questions Guided Reasoning shows beside the board: what to ask before a move, in the order a
 * careful player asks them. They extend the Read, Choose, Test, Verify routine with the checks a
 * hard position needs, so they still help when the move will not come.
 */
export type QuestionGroup = { key: string; title: string; questions: string[] }

export const REASONING_QUESTIONS: QuestionGroup[] = [
  {
    key: 'changed',
    title: 'What changed?',
    questions: [
      "What did my opponent's last move attack or threaten?",
      'What did it stop defending, and which lines did it open or close?',
      'What does my opponent want to play next if I do nothing?',
      'Was that move a mistake I can punish?',
    ],
  },
  {
    key: 'safety',
    title: 'Safety',
    questions: [
      'Am I in check, or is any of my pieces attacked?',
      'Which of my pieces are undefended, or defending too much?',
      'How safe is my king: open lines, weak squares, the back rank?',
      "How safe is my opponent's king?",
    ],
  },
  {
    key: 'forcing',
    title: 'Checks, captures, threats',
    questions: [
      'Which checks do I have, even the ones that look silly?',
      'Which captures do I have, and what does each one win or lose?',
      'Which threats can I make: mate, the queen, an undefended piece?',
      "Which of my opponent's pieces are undefended, pinned, overloaded, or short of squares?",
      'Are two enemy pieces on one line or a knight jump apart, ready for a fork, pin, or skewer?',
      'Can I remove a defender, or drive a piece away from what it guards?',
    ],
  },
  {
    key: 'candidates',
    title: 'Candidates',
    questions: [
      'What are my two or three candidate moves?',
      'Which of my pieces is doing least, and where would it be best?',
      'What is the position asking for: attack, defence, or a better piece?',
      'Is there a move I rejected too quickly because it gives up material?',
    ],
  },
  {
    key: 'calculate',
    title: 'Calculate',
    questions: [
      "For each candidate, what is my opponent's most forcing reply?",
      'How do I answer that reply, and where does the line end?',
      'Does either side have an in-between move I have missed?',
      'At the end of the line, who is better: material, king safety, activity?',
    ],
  },
  {
    key: 'verify',
    title: 'Before I move',
    questions: [
      'Is the square I am moving to safe?',
      'What does the moving piece stop defending, and which lines does it open?',
      'Is there a better version of this move: another piece, another order?',
      'If I changed my mind, did I check the new move again?',
    ],
  },
]

export const QUESTION_COUNT = REASONING_QUESTIONS.reduce((total, group) => total + group.questions.length, 0)
