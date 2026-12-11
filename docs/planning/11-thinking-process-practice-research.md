# Practising a thinking process before training speed

Researched on 2026-11-29 for the owner's report of rushing, overlooking the opponent's last move and threats, and finding better options only afterwards.

**Status:** Research and a proposal for discussion. This does not approve implementation, change Training List rules, or schedule work. The current stopping point remains in `03-delivery-plan.md`.

**Later owner clarification and decision (2026-11-29):** The immediate goal is repeated reasoning and familiarity with the questions, without clock pressure. The owner selected three untimed modes under Training: Guided Reasoning, Puzzle Loop, and Guided Game. The selected design is in `12-thinking-practice.md`, scheduled after the opening work in `03-delivery-plan.md`. The timing discussion below is research context and an earlier proposal, not a requirement for that feature; none of its modes has a speed target.

## Main finding

There is a reasonable evidence base for trying short, explicit reasoning practice, then reducing help and checking performance without prompts. There is no study here that establishes an optimal every-move checklist for a roughly 1300 rapid player, proves that this particular app drill will become automatic, or promises a rating gain. The recommendation below combines narrow chess experiments, experiments in other learning tasks, and identified coaching advice; those kinds of evidence should not be treated as interchangeable.

Rushing is a useful hypothesis, not an established diagnosis. A player can also miss a pattern they do not know, calculate inaccurately, stop a line too early, or attend to their own idea while overlooking conflicting evidence. More elapsed time alone does not demonstrate better thinking.

## What the primary sources support

### 1. Explaining a move has more direct support than merely clicking through questions

De Bruin, Rikers, and Schmidt assigned 45 complete novices to observe, predict, or predict and explain computer moves in king-and-rook versus king endings. The explanation condition produced better principled understanding and more successful mating in subsequent tests; prediction alone did not outperform observation. This supports asking for a short reason attached to a concrete position. The experiment did not test intermediate players, general middlegames, blunder reduction, or a lasting every-move habit. See the [original 2007 article](https://doi.org/10.1016/j.cedpsych.2006.01.001) and the author's [thesis, chapter 4, printed pp. 69–91](https://repub.eur.nl/pub/8144/proefschrift_de_bruin_final2.pdf).

**Product inference:** A response such as "Moving the knight opened the bishop's diagonal towards my queen" is more useful practice evidence than "Done". Selection of an attacked piece or a short line can provide the same concrete connection without requiring a paragraph.

### 2. Support can be reduced rather than kept permanently

Renkl and colleagues tested transitions from fully worked examples to increasingly incomplete examples and independent problems in one field and two laboratory experiments. Fading helped learning, especially near transfer; omitting the final solution steps first was more favourable than omitting the first steps first. These were cognitive learning tasks, not chess games. This establishes a basis for testing graduated help, not a validated chess progression or a fixed number of repetitions. See [the authors' institutional publication record and abstract](https://experts.azregents.edu/en/publications/from-example-study-to-problem-solving-smooth-transitions-help-lea/) and [the 2002 paper](https://doi.org/10.1080/00220970209599510).

**Product inference:** Begin with an explained demonstration, let the player complete missing reasoning, then show question cues only, and eventually remove cues. Fading worked answers and fading the checklist itself are separate design choices; only the former was tested in this paper.

### 3. Retrieving the questions is different from rereading them

Roediger and Karpicke compared repeated study with free recall of prose passages. Repeated study looked better on an immediate test, but prior recall tests produced better retention after two days or a week. This is causal evidence for retention of studied material, not proof of spontaneous use during chess. See [the original 2006 paper from the authors' lab](https://psychnet.wustl.edu/memory/wp-content/uploads/2018/04/Roediger-Karpicke-2006_PsychSci.pdf).

**Product inference:** Occasionally ask the player to recall the next question before showing it. Then test whether they apply the routine to a fresh board without seeing the questions. Remembering the words and noticing the right chess feature need separate checks.

### 4. A specific trigger is more actionable than "concentrate harder"

Gollwitzer and Brandstätter distinguished wanting an outcome from specifying the situation in which an action should begin. Their 1997 work included an observational field study and experimental field/laboratory studies of implementation intentions. These concerned starting goal-directed actions, not chess. See [the original paper, especially Studies 2 and 3](https://sparq.stanford.edu/sites/g/files/sbiybj19021/files/media/file/gollwitzer_brandstatter_1997_-_implementation_intentions_effective_goal_pursuit.pdf).

**Product inference:** Use an explicit cue: "When the opponent's move finishes, I first ask what changed." Repeatedly showing that transition may help practise initiating the routine. This does not establish that the entire reasoning sequence will become automatic or that an arbitrary delay will help.

### 5. Redundant instruction can become a burden

Kalyuga, Chandler, and Sweller's three experiments found that helpful diagram-and-text instruction changed as expertise increased: designs that initially benefited from integrated text later benefited from removing redundant text. This is evidence against keeping the same instructional detail for everyone indefinitely, not direct evidence that chess checklists cause choking. See [the original 1998 article and abstract](https://journals.sagepub.com/doi/10.1518/001872098779480587).

**Product inference:** Avoid a long mandatory form on every move. Teach the detail during training, allow compact cues, and measure whether the player can reason accurately with less help. Do not transplant conclusions about conscious control of expert motor skills into chess without evidence.

### 6. The first plausible idea can keep attention in the wrong place

Bilalić, McLeod, and Gobet used chess problems with a familiar solution and a better alternative. Their eye-tracking study found that players continued looking at features associated with their initial idea even while reporting that they were seeking another solution. This is chess-specific experimental evidence for attentional fixation, not a trial of a checklist remedy. See [the original 2008 paper](https://doi.org/10.1016/j.cognition.2008.05.005).

**Product inference:** Include positions where the natural-looking move fails, and ask the player to demonstrate the opponent's reply. Simply spending longer staring at the position is a weak success metric.

### 7. Speed and quality need to be measured together

Vidulich and Tsang's 2026 archival studies of elite players under different time controls found worse move quality under time pressure and adaptive use of deliberation. These were within-player analyses of high-level competition, not randomized training. See [the original open-access article](https://link.springer.com/article/10.1186/s41235-026-00727-9).

Sunde, Zegners, and Strittmatter reported an association between faster decisions and better moves in professional chess when decision time was chosen by the player. This observational association does not mean that forcing a player to hurry improves their decisions. See [their original working paper](https://arxiv.org/abs/2201.10808).

**Product inference:** Train reliability first, then experiment with time budgets while tracking accuracy. Do not award progress for elapsed time alone, impose one minimum wait on every position, or infer a universal number of seconds per move from these sources.

### 8. Chess coaching distinguishes finding a tactic from checking safety

Dan Heisman recommends inspecting the opponent's move, considering their forcing replies to one's candidate, and allocating more time to critical decisions in his [own thought-process principles](https://www.danheisman.com/thought-process-principles.html). In [*Is Your Move Safe?*, printed pp. 17–19](https://mongoosepress.com/Excerpts/isurmovesafe.pdf), he distinguishes recognizing a familiar pattern from verifying that it works in the actual position. He also points out that a puzzle announces an opportunity whereas a game requires the player to determine whether one exists.

This is first-party coaching advice. It supports the practical content of a drill, but it is not controlled evidence that his method, or a software version of it, reduces this owner's blunders.

### 9. Repetition should be distributed, and its benefits should not be overclaimed

Cepeda and colleagues varied study gaps and retention intervals while participants learned facts. The useful gap depended on how long information needed to be retained; there was no single universally optimal interval. See [the original 2008 paper from the research lab](https://laplab.ucsd.edu/articles/Cepeda%20et%20al%202008_psychsci.pdf).

Charness and colleagues found that accumulated serious study alone was the strongest predictor of chess skill among measured practice activities in two samples. Their retrospective, self-reported, correlational data do not establish a causal dose, an optimal app schedule, or an inevitable route to expertise. See [the original 2005 article](https://onlinelibrary.wiley.com/doi/10.1002/acp.1106).

**Product inference:** Use repeated short sessions on different days, with some later returns to earlier ideas and some unseen positions. Any proposed daily duration or spacing schedule is a starting experiment for the owner, not a scientifically established prescription.

## Audit of the current app

Checked against the working tree on 2026-11-29. This is a research proposal, not an approved implementation stage; delivery status remains in `03-delivery-plan.md`.

| What exists | What it teaches or measures | Gap for this request |
|---|---|---|
| Four available lessons, with three referenced Lichess exercises each | Last-move reading, candidates, strongest reply, final safety check | The questions are displayed as prose. The player does not practise answering them in sequence. |
| Five-question routine on the course dashboard | Read, assess the opponent's move, generate, test, verify | There is no progressive removal of prompts or test of independent use. |
| Full-line solving, hints, explanations, and normal-Puzzle performance classification | Whether the stored line was solved, errors, help, and elapsed time | A correct move does not establish that a threat was noticed or a reply considered. |
| Own Puzzles with the previous position/move and a stored engine line | Revisit positions before the owner's inaccuracies, mistakes, and blunders | Useful personal examples, but selected errors do not represent all decisions in a game. |

Local evidence: [`TrainingCourse.tsx`](../../frontend/src/TrainingCourse.tsx), [`grandmaster-thinking-method.json`](../../src/main/resources/training/grandmaster-thinking-method.json), [`OwnPuzzles.java`](../../src/main/java/com/chesstweek/training/OwnPuzzles.java), and [`OwnPuzzleCreation.java`](../../src/main/java/com/chesstweek/composition/ownpuzzles/OwnPuzzleCreation.java).

Two details matter:

- The existing course already asks what is wrong with the opponent's move, both in its dashboard and the first lesson's checklist. The contrary observation in the 2026-11-23 ideas note is now historical. The main missing part is practising the questions, rather than adding that wording.
- Course exercises show a fast-solve limit and update the normal-Puzzle Training Lists. The limit was 6 seconds for the first owner move plus 5 seconds for each additional owner move; since 2026-12-11 it is 30 seconds for every Puzzle. A slower clean first solve goes to Worth Repeating; it is not marked wrong. This policy trains fast solution recall and could encourage rushing during deliberate process practice. That is a design concern, not measured evidence about the owner's behaviour. See [`07-performance-training-lists.md`](07-performance-training-lists.md) and [`2026-11-22-method-puzzle-performance.md`](../dev/2026-11-22-method-puzzle-performance.md).

## Proposed routine for this owner

The owner identified rapid without increment, such as **10+0**, as the target. Use one short sequence with optional deeper questions, and practise it slowly before reducing time. The wording and grouping below are product proposals, not an experimentally validated chess algorithm.

1. **Read — what changed?** Notice check first. What did the move attack, uncover, stop defending, or make possible? What happens if I ignore it? There may be no immediate threat and no exploitable mistake.
2. **Choose — what useful move should I consider?** Meet urgent threats; look at sensible checks, captures, and threats, then an improving move when forcing play offers nothing. Compare another candidate when the position calls for it; do not require an arbitrary number on every turn.
3. **Test — after my move, what can they do?** Visualize the candidate, look for the opponent's most dangerous forcing reply, and find an answer. If the resulting position is still tactically unsettled, continue rather than stopping at a favourable capture.
4. **Verify — what did my move leave behind?** Check the destination, newly undefended pieces, and opened lines to the king or queen. Repeat this if the intended move changes.

The eventual recall cue is **Read, choose, test, verify**. A short safety scan happens on every move; depth varies with danger, uncertainty, and the remaining clock. Neither "every move is a tactic" nor "every opponent move is wrong" is a useful assumption. This is consistent with Heisman's coaching on candidate safety and allocating time to critical moves, rather than a fixed delay: [Thought Process Principles](https://www.danheisman.com/thought-process-principles.html).

Ten minutes is 600 seconds for the entire game. For illustration, a 40-move game permits an average of 15 seconds per move if all time is used. This arithmetic is not a move-time prescription: games have different lengths, and critical positions need more time than straightforward ones. A permanent form with many required answers would work against the target time control.

## Proposed practice progression

| Phase | What the player does | What the app should establish |
|---|---|---|
| Guided, untimed | See the opponent's last move played from the preceding position. Answer a question with a short explanation or board annotation before feedback. Start with examples simple enough to reason about successfully. | Can the player identify a concrete change and explain the relevant reply, with help? |
| Connected routine | Work through the whole sequence on one position. Choose a candidate and predict the opponent's reply before submitting the final move. Repeat after an opponent reply in a continuation. | Can the player connect noticing, choosing, and checking, rather than perform isolated lesson tasks? |
| Reduced help | Replace full questions with the four cue words, then hide the cues. Keep help available and label assisted attempts honestly. Use unfamiliar positions. | Does the routine survive removal of the prompt and of memorized solutions? |
| Clock practice | Introduce a total clock over mixed decisions or continuations, tailored towards 10+0. Record decision quality and time together. Restore help when necessary. | Does better pace preserve safety and leave enough time for later moves? |
| Transfer check | Review subsequently completed 10+0 games and compare new unprompted exercises. | Are the targeted oversights less frequent outside the guided drill? |

These are phases to test, not a fixed-duration course or mandatory unlock ladder. There is no evidence-based number of repetitions or days after which this exact routine becomes automatic.

Include defensive positions, opportunities to punish an error, quiet positions, and positions where an apparent threat is harmless. Hide theme names, error severity, solutions, and evaluative hints until the response is committed. A known-tactic puzzle and a position drawn only from one's own errors both provide selection clues; mix in ordinary positions from completed games or authored examples. The need to distinguish puzzle cues from game decisions is also made explicitly in Heisman's [Is Your Move Safe? excerpt, printed p.18](https://mongoosepress.com/Excerpts/isurmovesafe.pdf).

### Feedback and grading

Ask for evidence rather than an "I checked" checkbox. For example, identify the attacked piece or opened line, propose a candidate, then record the opponent reply that would refute it. Give neutral feedback on the particular step after the player's commitment. An optional "not sure" response is more useful than forcing a guess or a false claim of confidence.

Keep three results distinct: **response correctness**, **assistance used**, and **move outcome**. A player can find the puzzle move without a sound explanation, or notice the right threat but fail to calculate a defence. Asking a question is not equivalent to answering it accurately. Step-completion events and self-ratings are imperfect proxies for thinking and must be labelled accordingly.

The current data is insufficient to grade all of this automatically. The engine's stored top line does not prove every threat, identify every safe candidate, or supply the strongest reply to an arbitrary proposed move. An `allowed` tactic may arise only after the owner's error; it does not by itself prove there was an immediate threat beforehand. Free-text explanations need self-comparison or human review unless a separate grading approach is established. Automatically grade only authored accepted answers or concrete facts supported by validated chess analysis. When evidence is incomplete, say so. Do not mark a sensible alternative candidate wrong merely because it differs from the stored top move.

For an initial slice, use a small set of curated examples, original answer explanations, and self-comparison. Reuse Own Puzzle provenance where helpful, but add a few ordinary positions. Keep drill progress independent from existing Puzzle Training Lists: untimed reasoning and help should not silently change the owner-approved speed and hint policy. This would be a new practice mode requiring an owner decision before implementation, not a change to the rules in `07-performance-training-lists.md`.

## How to tell whether it helps

Before training, collect a small baseline from unfamiliar mixed positions and completed 10+0 games. Repeat comparable checks after practice. Keep time control and analysis settings consistent, record sample sizes, and treat changes as personal pilot observations rather than causal proof.

- **Unprompted recognition:** does the player identify the relevant threat or change before seeing feedback, including correctly reporting no immediate threat in suitable examples?
- **Reply testing:** can the player give a relevant forcing reply and a sound response on new positions? Count correct answers separately from self-reported completion.
- **Move safety:** track avoidable tactical losses per owner move or reviewed decision, with counts and a consistent definition. Do not count only total blunders per game, which varies with game length and difficulty.
- **Clock use:** watch remaining time and time losses as well as solve speed. Faster rehearsed answers are not enough if the player repeatedly runs out of time in 10+0.
- **Error causes:** after feedback, optionally distinguish "I skipped the check", "I looked but did not recognize the tactic", "I miscalculated", and "I was short of time". These are fallible retrospective reports, not causes established by an engine label.

Rushing is a plausible explanation for the owner's experience, not a diagnosis. In observational chess data, difficulty and uncertainty also matter, and longer thinking can accompany worse decisions because difficult positions elicit more thought. Anderson, Kleinberg, and Mullainathan's analysis makes this caveat explicit; its tablebase endgames and mainly three-minute online sample do not establish the ideal pace for this owner's rapid games: [Assessing Human Error Against a Benchmark of Perfection, section 3.3, printed p.45:17](https://www.cs.toronto.edu/~ashton/pubs/tbase-tkdd.pdf).

## Recommended next decision

Develop the existing question-drill idea into a small **untimed thinking-practice pilot**, followed by reduced-prompt checks, before investing in broad automatic grading or speed progression. The first design should make the player show what changed and what reply they considered. Test whether that helps on new positions and later games. Record any approved scope in the product and delivery plans before adding application code; the current delivery sequence is unchanged by this investigation.

## Remaining uncertainty

The strongest direct learning experiment here concerns complete novices and one elementary endgame. The most applicable every-move content comes from coaching. General learning experiments support trying explanation, recall and reduced support, but they do not validate the proposed interface or guarantee application during a match. The appropriate next step is a small, reviewable practice design with explicit transfer checks, followed by an owner trial before a larger course expansion.
