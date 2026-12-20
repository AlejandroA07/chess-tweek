# Learning concepts: research and feature ideas

Research for the owner, 2026-12-16. The owner is an intermediate club player who solves Lichess Puzzles in roughly the 1500–2300 band. They named four concepts as the most important at this stage:

1. **Anti-blunder**: before committing to a move, check the opponent's checks, captures, threats, and other forcing replies.
2. **Piece progress**: every move should do something useful. It gains a tempo, sets up a tactic, develops, or improves an inactive piece.
3. **Pawn structures**: the common structures and the plans each one suggests, with priority on the owner's openings, the London System (White) and the Caro-Kann Defense (Black).
4. **Positional chess**: weak squares, outposts, good and bad bishops, open files, space, piece activity, prophylaxis, and imbalances.

How to read this file. The first section summarises what cognitive research says about how chess skill is learned, and what that means for designing training. Each concept then has its own section: what it is (in this file's own words), why it matters at this stage, the methods, feature ideas for Chess Tweek, and books, videos, and free resources. The last sections give a suggested learning order, the best ideas by value and effort, and every source. References in square brackets, such as [R2], point to the "Sources" list.

The feature ideas follow the app's existing rules. Teaching text is original, positions come from the Lichess Puzzle Library or the owner's own games ([ADR 0012](../adr/0012-original-training-content.md)), and a Puzzle is stored once and referenced everywhere ([ADR 0009](../adr/0009-one-shared-puzzle-library.md)). Domain words follow the [glossary](../../GLOSSARY.md). Effort is rough: **S** is a frontend change or a small query over data the app already has, **M** is a new derived index or endpoint plus a page, and **L** is new chess logic, a new engine workflow, or curated data. Value is for this owner now.

## What research says about how chess skill is learned

- **Strong players recognise patterns; they do not out-calculate weaker players.** De Groot's think-aloud studies of masters in the 1930s and 1940s found that grandmasters did not search more moves than club players. They found the good moves sooner and saw the position more accurately [R1]. Chase and Simon showed that masters recall real positions far better than novices but lose most of that advantage on random positions. Their explanation was that masters store familiar groups of pieces ("chunks") [R2]. Gobet and Simon extended this to **templates**: larger structures in long-term memory with a fixed core and open slots, linked to plans and moves [R3].
  - *For training design:* a pawn structure or a recurring tactical setup can work as a template. The useful unit to drill is one recurring pattern with its typical plans. This is what Pattern Families already do for forks ([pattern-families](../specs/pattern-families.md)), and the same idea fits structures.
- **Deliberate practice matters most, but it does not explain everything.** Ericsson, Krampe and Tesch-Römer defined deliberate practice as effortful activity designed to improve performance, with feedback [R4]. In chess, Charness and colleagues found that accumulated serious study alone was the strongest practice-related predictor of skill [R5]. A 2019 reanalysis of the same data estimated that domain-specific experience explains about a third of the variance in skill, so other factors matter too [R7]. Gobet and Campitelli found that practice was necessary but not sufficient, and that starting age also mattered [R6].
  - *For training design:* deliberate practice means focused, effortful exercises with immediate feedback, and it beats casual play. Stockfish can supply that feedback right after every move.
- **Slowing down to deliberate improves move choice at every level.** Moxley and colleagues compared the move players first considered with the move they finally chose on tactical problems. Extra thinking improved the choice for both experts and weaker players, on easy and hard problems alike [R8]. Chabris and Hearst compared grandmaster errors across classical, rapid, and blindfold games. They found that thinking time mattered more for avoiding blunders than seeing the board [R10]. *Caveat:* Sunde and colleagues found that, among professionals, faster moves were on average better moves, probably because players think longer when a position is harder [R11]. Time is spent where it is needed. It does not cause quality by itself.
  - *For training design:* a short, structured check before a move is supported by the evidence. The goal is a fast habit, not a long ritual.
- **A first idea can hide a better one (the Einstellung effect).** Bilalić, McLeod and Gobet tracked players' eye movements. Once players had found a familiar solution, they kept looking at squares related to it, even while they said they were searching for something better [R9].
  - *For training design:* this supports Kotov's advice to list candidate moves before calculating [B3]. It also supports drills that ask "what else?" after the owner has found a good move.
- **Spacing and retrieval help memory.** A meta-analysis of spaced practice found that spreading reviews out improves long-term retention, and that the best gap grows with how long the knowledge must last [R12]. Being tested on material improves long-term retention more than re-reading it, even though re-reading feels more effective [R13].
  - *For training design:* the Training Lists already turn misses into repeated attempts ([puzzle-training-lists](../specs/puzzle-training-lists.md)). New drills should feed the same lists, not build a separate scheduler.

## 1. Anti-blunder

### What it is

Before releasing a move, ask what the opponent can do in reply, especially their **forcing** replies: checks, captures, and threats of mate or of winning material. A move is safe only if every forcing reply can be met. Heisman calls playing without this check "Hope Chess": you move and hope that any threat can be answered next turn. "Real Chess" checks the opponent's checks, captures, and threats for every candidate move, on every move [W1][W2]. Hertan's version starts from the attacking side. Look at the most forcing moves first, including ones that look absurd, as an engine does, because human players filter them out too early [B2].

### Why it matters at this stage

- At 1500–2300 most games are still decided by tactical oversights, not by strategy. Heisman argues that the safety check is necessary but not sufficient. It will not make you strong, but skipping it caps your improvement [W2].
- The check must become fast and automatic, and the research supports a short, structured pause before committing [R8][R10].
- The owner's existing material already points this way. The Guided Reasoning questions include "What did my opponent's last move attack or threaten?" and "Which checks do I have, even the ones that look silly?" (`frontend/src/features/practice/guidedReasoningQuestions.ts`). What is still missing is **practice that tests whether the owner actually does the check**.

### Key methods and heuristics

- **CCT for both sides:** list your checks, captures, and threats, then your opponent's replies to your chosen move [W1][B2].
- **"What does my opponent want?"** After each opponent move, ask what it attacks, what it stopped defending, and which lines it opened. This is the "What changed?" group in Guided Reasoning.
- **Blunder check on the final move:** after choosing, look once more at the position after your move, from the opponent's side [B1][B4].
- **Kotov's candidate list:** name the candidates first, then calculate each, to avoid locking onto one idea [B3][R9].
- **Watch for the opponent's counter-threats** (intermezzo, counter-attack on something more valuable), which Aagaard's calculation training stresses [B5].

### Feature ideas for Chess Tweek

| Idea | What it trains | Reuses | Effort | Value |
|---|---|---|---|---|
| **Threat-first Puzzles.** Every Lichess Puzzle's stored FEN is the position *before* the opponent's move, and the first move of the line is that move [W8]. Show that position and the opponent's move, then ask "what does this threaten?" before the board becomes playable. The owner marks the threatened target or the threatening move; the answer comes from the Puzzle's own solution. | Reading the opponent's last move | Puzzle Library, Puzzle player, Training Lists | S–M | High |
| **"Is it safe?" drill from the owner's blunders.** From Game Review, take every owner move labelled Mistake or Blunder where the tactic was **allowed** (hanging piece, fork, back rank, allowed mate, which `TacticDetector` already finds). Show the position *before* the move with the played move offered as a candidate. The owner answers "safe" or "unsafe", and if unsafe plays the opponent's punishing reply. Mix in safe moves from the same games as controls. | The blunder check on the owner's own pattern of errors | Game Review labels and tactics, owner's games, Own Puzzles storage, Training Lists | M | Very high |
| **Blunder-check gate** in the Thinking Guide cards. Before a move is accepted, the owner lists the opponent's checks, captures, and threats after it, by clicking moves on a "their reply" board. Stockfish (MultiPV) checks the list: did the owner miss a forcing reply that changes the evaluation by a lot? The gate is optional and can be turned off. | Doing CCT under real game conditions | Thinking Guide cards, playthrough judging, Stockfish adapter | M–L | High |
| **Defensive Puzzle sets.** Collections and Pattern Family-style packages for the Lichess Themes `defensiveMove` ("a precise move… needed to avoid losing material") and `equality` ("come back from a losing position") [W7]. In these Puzzles the owner must find the opponent's threat and parry it. | Seeing and meeting threats | Theme categories, Practice Sessions, Training Lists | S | High |
| **Missed-reply report.** In Game Review, for each Blunder, record whether the punishing reply was a check, a capture, or a quiet threat. Over many games this shows the owner's blind spot ("you mostly miss quiet threats and long-range captures"). | Self-knowledge, choosing what to drill | Game Review, `TacticDetector` | S–M | Medium |
| **Forcing-moves-first warm-up.** Before a Puzzle, the owner lists all of their own checks and captures in 30 seconds. The app compares the list with the legal moves (no engine needed) and then reveals the Puzzle. This follows Hertan's "computer eyes" idea [B2]. | Exhaustive scanning of forcing moves | Puzzle player, move generator | S | Medium |

### Books

- Dan Heisman, *The Improving Chess Thinker* (Mongoose Press; 2nd ed. 2014). Think-aloud protocols of players from beginner to master, and where their thinking breaks down [B1].
- Dan Heisman, *Is Your Move Safe?* (Mongoose Press, 2016). More than 150 positions where the task is to decide whether a candidate move is safe; a defensive counterpart to tactics books [B4]. This is the closest book to the "Is it safe?" drill above.
- Charles Hertan, *Forcing Chess Moves* (New in Chess; new and extended 4th ed.). "Computer eyes": look at the most forcing moves first. Won the ChessCafe Book of the Year award [B2].
- Alexander Kotov, *Think Like a Grandmaster* (Batsford, first English edition 1971). Candidate moves and the "tree of analysis". Later authors, such as Nunn, criticised its strict rule of analysing each branch only once [B3].
- Jacob Aagaard, *Grandmaster Preparation: Calculation* (Quality Chess, 2012; 2nd ed. 2020). Demanding. Best after the safety check is a habit [B5].

### Videos and courses

- John Bartholomew, *Chess Fundamentals* playlist, especially "#1: Undefended Pieces" and "#3: Typical Mistakes" [V1][V2][V3].
- John Bartholomew, "You Just Blundered. Now What?" [V4], and the *Climbing the Rating Ladder* playlist, where he explains his thinking against lower-rated opponents [V5].
- ChessNetwork, "An Introduction to Chess Thinking" and "STOP before you chop" (Beginner to Chess Master #12 and #28) [V6][V7].
- Daniel Naroditsky's speedrun playlist, where he says his thoughts aloud on every move, including his safety checks [V8].

### Free online resources

- Heisman, "The Secrets to 'Real' Chess" (ChessCafe, 1999) and "Passive vs Basic Hope Chess" (Chess.com) [W1][W2].
- Lichess Puzzle Themes "Defensive move", "Hanging piece", "Intermezzo", and "Equality" [W6][W7].

## 2. Piece progress

### What it is

Each move should improve the position in a way you can name: it develops a piece, gains time by attacking something, prepares a tactic or a pawn break, improves the worst-placed piece, or stops the opponent's plan. A move that does none of these, or that moves the same piece back and forth without reason, wastes a tempo. When nothing forcing works, the usual advice is to find your **least active piece** and give it a better square (the "worst piece" idea). The Thinking Guide card "Active Middlegame Play" already carries this rule of thumb ([thinking-guide](../specs/thinking-guide.md)).

### Why it matters at this stage

- Once the obvious tactics are handled, club games are often lost by drifting: moves that are safe but aimless let the opponent take over. Stean's *Simple Chess* is written for players who find planning "an almost impenetrable mystery" [B9].
- Purposeful moves also create tactics. An active piece produces more forcing moves next turn, which ties this concept to concept 1.
- Game Review already measures some of this: `PositionalObservations` compares development and mobility between the played move and the engine's line. So a "progress" signal can be built partly from existing data.

### Key methods and heuristics

- **Worst piece first:** when there is no forcing move, find the piece doing least and ask where it would be best. This is a Guided Reasoning question already.
- **Moves with tempo:** prefer a developing move that also attacks something; avoid moving a piece twice in the opening without a reason (card 1 guiding text).
- **Name the purpose:** before moving, finish the sentence "this move ...". If the answer is "nothing in particular", look again. Hellsten's exercises train this through the plans of many middlegames [B7].
- **Retreats can be progress:** a backward move that sends a piece to a better square counts. See Schrantz's "Retreat! The Power of Backward Moves" [V17].
- **Prophylaxis counts too:** stopping the opponent's best idea is progress (see concept 4).

### Feature ideas for Chess Tweek

| Idea | What it trains | Reuses | Effort | Value |
|---|---|---|---|---|
| **Progress label on each owner move** in Game Review: Developed, Gained tempo (attacks a piece that must move), Improved piece (more mobility or a better square), Created threat, Prepared a break, Prophylactic, or **No clear purpose** (none of these, and the evaluation dropped). Most labels can be computed from the move and the position; "no clear purpose" needs Stockfish's evaluation. | Seeing wasted moves in your own games | Game Review, `PositionalObservations` (development, mobility), `TacticDetector` | M | High |
| **Worst-piece drill.** From quiet positions (Puzzles with the Theme `quietMove`, or owner positions where Stockfish's best move is not a check or capture), the owner first clicks the piece to improve, then plays the move. Stockfish compares: did the best line move the same piece? Credit is given when the owner's piece and target square are in Stockfish's top 3. | Choosing which piece to improve | Puzzle Library (`quietMove`), owner's games, Stockfish MultiPV | M | High |
| **"Name the purpose" in Thinking Guide cards 2 and 3.** Before each move the owner picks one purpose from a short list (develop, tempo, improve piece, threat, break, prophylaxis). After the move the app shows whether Stockfish's move had a purpose of the same kind. No free text, so no language processing is needed. | The habit of purposeful moves | Thinking Guide cards, playthrough judging | S–M | Medium |
| **Tempo count for the opening.** In Opening Readiness, show how many moves were spent on development, castling, and central pawns versus repeated or idle moves when the line ends. | Not wasting time in the opening | Opening Readiness card | S | Medium |
| **Quiet-move Puzzle packages.** Pattern-family-style packages of `quietMove` Puzzles rated 1500–2299, fewest pieces first. The Lichess definition is "a move that does not check, capture, or create an immediate threat… it prepares a hidden and unavoidable threat" [W7]. | Finding strong non-forcing moves | Pattern Family machinery, Theme categories | S–M | Medium |

### Books

- Michael Stean, *Simple Chess* (Dover algebraic edition 2003; originally Faber). A short introduction to strategy through outposts, weak pawns, open files, and the use of pieces [B9].
- Johan Hellsten, *Mastering Chess Strategy* (Everyman Chess, 2010). More than 350 exercises; the premise is that strategy, like tactics, improves through practice [B7].
- Artur Yusupov, the nine-volume course (*Build Up Your Chess*, *Boost Your Chess*, *Chess Evolution*, Quality Chess). It covers tactics, positional play, and planning in graded steps; the series received FIDE's Boleslavsky Medal [B12].
- Mikhail Shereshevsky, *The Shereshevsky Method to Improve in Chess* (New in Chess, 2018). It reworks his *Endgame Strategy* and *The Soviet Chess Conveyor* and includes study of the classics [B8]. Note: the title *Mastering Chess Strategy* is Hellsten's, not Shereshevsky's.

### Videos and courses

- Hanging Pawns, "Understanding Initiative in Chess" and "Understanding Space in Chess" in the *Understanding Pawn Structures* playlist [V9][V10].
- Saint Louis Chess Club, Jonathan Schrantz's Strategy Sessions "Three Active Piece Play Puzzles" and "Retreat! The Power of Backward Moves" [V16][V17].
- ChessNetwork, "The Element of Time in Chess" (Beginner to Chess Master #11) [V18].
- John Bartholomew, *Chess Fundamentals* "#2: Coordination" in the playlist [V1].

### Free online resources

- Hanging Pawns' *Middlegame Strategy* playlist [V11].
- The existing Thinking Guide card guiding texts in the app (original wording, [thinking-guide](../specs/thinking-guide.md)).

## 3. Pawn structures

### What it is

The pawn skeleton changes slowly, so it decides which squares are weak, which files open, which pawn breaks are possible, and where each side should play. A structure carries typical plans: for example, the minority attack in the Carlsbad structure, or play against a lone d-pawn (the isolated queen's pawn, IQP). Flores Rios groups 28 structures into families, among them the d4/d5 family (IQP, hanging pawns, Caro-Kann formation, Slav formation, Carlsbad, Stonewall), Sicilian structures (Hedgehog, Maroczy), the Benoni, the King's Indian, and the French [B6][W5]. Learning a structure as a template with its plans is the kind of knowledge Gobet and Simon describe [R3].

### Why it matters at this stage

- Above about 1800, players who share tactical ability are separated by planning. A plan read from the structure is the most reliable plan in a quiet position.
- The owner's openings lead to a small number of structures. That makes structure study cheap: master a handful and they recur every game.

### Structures from the owner's openings

**London System (White).** In this file's own words, based on the sources cited:

- **London versus ...d5 with ...c6/...e6.** White sets up a triangle (d4, e3, c3) with the bishop outside the chain on f4. Typical plans: a knight on e5 backed by f4, or a kingside attack, while Black prepares ...c5 or ...e5. These are slow structures where piece progress (concept 2) matters most [V36][V37].
- **London versus an early ...c5.** Black can aim for Benoni-like or reversed-Queen's-Gambit structures; Hanging Pawns has a video on exactly this [V14].
- **When c4 or dxc5 appears**, the game can turn into an IQP or hanging-pawns position, so those two structures belong in the owner's set [B6].

**Caro-Kann Defense (Black).**

- **Classical / main lines (...dxe4, ...Bf5 or ...Nd7).** White has a d4 pawn against Black's c6/e6; Black is solid with no weaknesses but less space. Black's typical break is ...c5 (sometimes ...e5); White often expands on the kingside. Flores Rios gives this its own chapter ("Caro-Kann Formation") [B6][V19][V20].
- **Advance variation (e5).** A French-like pawn chain, with the difference that Black's light-squared bishop is developed outside the chain. Black attacks the base with ...c5, and sometimes ...f6 [V21].
- **Exchange variation (exd5 cxd5).** A Carlsbad structure with colours reversed, so the minority attack is available to the side with the queenside majority [V22][V23][V24].
- **Panov–Botvinnik (c4).** Usually an IQP for White, which Black blockades on d5 and attacks [V25][V26].
- Hanging Pawns has a video on the risks of the Caro-Kann structure from Black's side [V27].

### Other common structures worth knowing

Covered by Flores Rios [B6], Soltis [B10], the Hellsten Chess.com course [W4], and the videos below: hanging pawns, the Slav formation, the Stonewall, the French (several types), the Maroczy bind, the Hedgehog, King's Indian types, and the Benoni.

### Key methods and heuristics

- **Learn by model games**, not by rules alone: Flores Rios uses about 140 annotated examples with exercises [W5].
- **For each structure, know** the pawn breaks for both sides, the good and bad minor pieces, the squares that matter, and which endgames are good for whom.
- **Classify your own games** by the structure that came out of the opening, and study the ones that recur.
- **Space study out:** revisit a structure after days or weeks, not in one sitting [R12].

### Feature ideas for Chess Tweek

| Idea | What it trains | Reuses | Effort | Value |
|---|---|---|---|---|
| **Pawn-structure classifier.** Recognise a structure from the pawns alone, with fixed rules for about 10 structures (IQP, hanging pawns, Carlsbad, Caro-Kann formation, Slav, French chain, Stonewall, Maroczy, Hedgehog, KID, Benoni). Run it on the owner's games at the end of the opening (Game Review's `GamePhases`) and on Puzzles. A rule set is checkable chess logic, not engine guesswork. | Recognising structures | Game Review phases, owner's games, Puzzle Library (derived index rebuilt after import, as Pattern Families are) | M–L | Very high |
| **Puzzles by structure.** With the classifier, filter `middlegame` Puzzles by structure, and offer packages such as "IQP, 1700–1899", fewest pieces first, as Pattern Families do. Strategic Themes (`advantage`, `quietMove`) inside a structure show its typical tactics. | Typical tactics of each structure | Classifier, Pattern Family packages, Training Lists | M | High |
| **"Your structures" report.** Show how often each structure appeared in the owner's games, the owner's score in each, and the average Game Review accuracy loss. It answers "which structure should I study next?" | Choosing what to study | Classifier, Game Review | S (after classifier) | High |
| **Guess the plan.** From a position in a structure, the owner picks a plan from 3–4 options (for example "minority attack", "central break ...c5", "kingside attack"). Stockfish's best line is replayed to show which plan it follows. Without curated master games this is limited to plans whose first moves can be recognised (a named pawn break, a pawn moving toward a wing). The explanation text must be original (ADR 0012). | Linking structure to plan | Classifier, Stockfish lines, owner's games | L | High |
| **Pawn-break trainer.** In positions from the owner's games and Puzzles, ask "which pawn break is coming, for either side?" The answer is checked against the pawn moves in Stockfish's first 6–8 plies. | Seeing breaks before they happen | Stockfish, `PositionalObservations` (pawn features) | M | Medium |
| **Structure card in Thinking Guide card 3.** When a kept line enters a known structure, show its name and a short original note on typical plans next to the questions. | Applying structure knowledge in play | Classifier, Thinking Guide card 3 | S (after classifier) | Medium |

### Books

- Mauricio Flores Rios, *Chess Structures: A Grandmaster Guide* (Quality Chess, 2015). 28 structures grouped in families, with model games and 50 exercises. The best single book for this concept [B6][W5].
- Andrew Soltis, *Pawn Structure Chess* (David McKay 1976; updated Batsford edition 2013). The classic organised by structure [B10].
- Johan Hellsten, *Mastering Chess Strategy* (Everyman Chess, 2010). Exercises on pawn play among other topics [B7].

### Videos and courses

- Hanging Pawns, *Understanding Pawn Structures* playlist ("Introduction and Basics of Positional Play", "Closed vs Open Positions", "Static vs Dynamic Structures"). The videos are numbered as parts of 30, so check the playlist for later parts [V12][V28][V29].
- Hanging Pawns, *Chess Middlegames* videos: "Isolated Pawn Positions", "The Minority Attack", "Pawn Breakthroughs", "The Backward Pawn" [V25][V23][V30][V31].
- Hanging Pawns, *Complete Caro-Kann* playlist, with structure-focused training games [V13][V19][V20].
- Saint Louis Chess Club: Jonathan Schrantz's *Pawn Structure* Strategy Sessions (#1 Maróczy Bind, #2 French, #3 King's Indian); GM Yasser Seirawan's "Pawn Structure" lecture (2012); GM Denes Boros, "Carlsbad Pawn Structure is Trench Warfare!" [V32][V33][V34][V35][V24].
- Daniel Naroditsky, "Master Class | Learn The London" and "London System Unveiled", and "Master Class | Caro-Kann Defense" speedruns [V36][V37][V38].
- Chess.com course *Every Pawn Structure Explained* by GM Johan Hellsten (30 structures, released 2021; requires a membership) [W4].

### Free online resources

- The Hanging Pawns and Saint Louis Chess Club videos above are free on YouTube.
- Lichess has community studies on pawn structures; they were not checked one by one for this file, because Lichess refused automated page fetches.

## 4. Positional chess

### What it is

Judging and improving a position when there is no tactic. The main ideas:

- **Weak squares and outposts:** squares that no enemy pawn can attack any more; a knight placed there can be very strong.
- **Good and bad bishops:** a bishop blocked by its own pawns on its own colour is "bad"; colour complexes are the squares of one colour that a side can no longer control [V39].
- **Open files and ranks:** rooks belong on them; the side that controls the file can enter the enemy position.
- **Space:** more room behind your pawns lets your pieces move between wings [V10].
- **Piece activity:** what each piece attacks and controls.
- **Prophylaxis:** asking what the opponent wants to do and preventing it, an idea first set out by Nimzowitsch and developed by Dvoretsky and his pupils [B13][B11].
- **Imbalances:** Silman's list of the differences that decide plans: superior minor piece, pawn structure, space, material, control of a key file, control of a hole or weak square, lead in development, initiative, king safety, and static versus dynamic factors [W3][B14].

### Why it matters at this stage

- Between 1800 and 2200 Puzzles are mostly tactics, but games are often decided by small positional errors that later produce the tactics. Game Review already labels many of the owner's Inaccuracies, and the observations (bishop pair, king shelter, open files near the king, isolated, doubled, and passed pawns) show which positional features changed.
- Prophylaxis fits with anti-blunder: "what does my opponent want?" is the same question asked about plans instead of tactics.

### Key methods and heuristics

- **Imbalance checklist** at quiet moments: list the differences, then choose a plan that uses yours [W3].
- **Prophylactic question:** "if it were my opponent's move, what would they play?" [B11][V40][V41].
- **Exchange with a purpose:** trade your bad pieces and their good ones; keep pieces that control your outposts.
- **Static versus dynamic:** know whether your advantage lasts (structure) or fades (development, initiative) and play accordingly [V42].

### Feature ideas for Chess Tweek

| Idea | What it trains | Reuses | Effort | Value |
|---|---|---|---|---|
| **Positional-mistake Own Puzzles.** Today Own Puzzles come from tactical mistakes. Add positions where the owner's Inaccuracy or Mistake has **no tactic** but a positional observation (lost bishop pair, weakened king shelter, a new isolated or doubled pawn, a big mobility loss). The task is to find Stockfish's move, or one of its top 3. | Seeing quiet positional errors in your own games | Game Review, `PositionalObservations`, Own Puzzles, Training Lists | M | Very high |
| **Opponent's-plan drill (prophylaxis).** Show a quiet position and ask "what does your opponent want to play?". The owner plays the opponent's move; it is accepted if it is Stockfish's best move for the opponent with a null move (a pass) for the owner, which is how "the threat" is defined in engines. Then the owner finds the prophylactic move. | Prophylactic thinking | Stockfish adapter (needs a null-move or side-to-move swap), owner's games | M–L | High |
| **Imbalance tagging.** In Game Review, show the imbalances in the position at the end of the opening and at each Inaccuracy: bishop pair, good or bad bishop, outposts, open files, space count, lead in development. Most are computable from the position; a few (good versus bad bishop) need fixed rules. | Reading the position | Game Review, `PositionalObservations` | M | Medium |
| **Outpost and weak-square finder.** Before the move, the owner marks the squares that are outposts for either side; the app checks them with a rule (no enemy pawn can attack the square, and a friendly pawn supports it). | Seeing weak squares | Position rules only | S–M | Medium |
| **Good-bishop/bad-bishop trade drill.** From Puzzles and owner positions where Stockfish's top move trades a minor piece, ask which piece to trade and why, checked against the engine. | Exchange decisions | Stockfish MultiPV, owner's games | M | Medium |

### Books

- Jeremy Silman, *How to Reassess Your Chess* (Siles Press, 4th ed. 2010). The imbalances method; completely rewritten for that edition [B14][W3].
- Aron Nimzowitsch, *My System* (1925; several English editions, including Hays's *21st Century Edition* and translations from Quality Chess and New in Chess). The origin of prophylaxis, blockade, and overprotection [B13].
- John Watson, *Secrets of Modern Chess Strategy: Advances since Nimzowitsch* (Gambit, 1998). How strategy changed after Nimzowitsch; for later study [B15].
- Michael Stean, *Simple Chess* [B9], and Johan Hellsten, *Mastering Chess Strategy* [B7], as in concept 2.
- Mark Dvoretsky and Artur Yusupov, *Positional Play* / *Secrets of Positional Play* (Batsford 1996; Olms, School of Future Champions 4). Prophylaxis is its main theme. Advanced [B11].

### Videos and courses

- Hanging Pawns: "Color Complexes in Chess", "Understanding Space in Chess", "Static vs Dynamic Weaknesses" [V39][V10][V42].
- Saint Louis Chess Club: "Chess Prophylaxis" (Schrantz), "Prophylaxis: Chess Prevention" (WGM Sabina Foisor), "Identifying and Controlling Key Squares" (Schrantz) [V40][V41][V43].
- ChessNetwork, "What are Chess Holes?" (Beginner to Chess Master #13) [V44].
- Chess.com lesson course *Prophylactic Thinking* with GM Artur Yusupov and GM Jan Gustafsson (membership) [W9].

### Free online resources

- Silman, "How to Evaluate Chess Positions" (Chess.com), which lists the imbalances [W3].
- The Lichess Practice sections found in search results cover tactics, checkmates, and endgames; no positional section was found [W10].

## Comparison with Lichess and Chess.com

- **Lichess Practice** has sections on checkmates, fundamental and advanced tactics, pawn endgames, and rook endgames. Its full page could not be fetched; the section list comes from search results [W10].
- **Lichess Puzzle Themes** include `defensiveMove`, `hangingPiece`, `quietMove`, `intermezzo`, `advantage`, and `equality`, all already in Chess Tweek's Puzzle Library [W6][W7].
- **Chess.com Lessons** has paid video courses with built-in exercises, such as *Every Pawn Structure Explained* and *Prophylactic Thinking* [W4][W9].
- Neither site, as far as could be checked, offers drills built from the **owner's own blunders** with the safety check as the task, a structure classifier over the owner's games, or a progress label per move. Those are the gaps where Chess Tweek's local Game Review data gives it an edge.

## Suggested order and next steps

### Learning order

1. **Anti-blunder first.** It is the cheapest rating gain, and every other concept depends on not losing material on the way. Make the safety check a habit with drills on the owner's own blunders, then keep it alive in Thinking Guide play.
2. **Piece progress second.** Once moves are safe, make them purposeful. This is the bridge between tactics and strategy.
3. **Pawn structures third**, starting with the owner's openings: the Caro-Kann formation, the Advance chain, the reversed Carlsbad, the IQP (Panov and London lines with c4), then hanging pawns and the London triangle structures.
4. **Positional chess alongside 3.** Imbalances and prophylaxis give the vocabulary for structure plans; study them with the structures, not as a separate subject.

Throughout: keep a daily Puzzle routine in the Training Lists, the spaced and tested practice the research supports [R12][R13].

### Best value for effort (candidates for GitHub issues)

1. **"Is it safe?" drill from the owner's blunders** (concept 1, M). Uses data the app already has (Game Review labels and "allowed" tactics) and trains the habit the owner named first, on the owner's own errors.
2. **Threat-first Puzzles** (concept 1, S–M). Every Lichess Puzzle already starts with the opponent's move, so "what does it threaten?" can be asked of millions of positions with no new chess logic.
3. **Pawn-structure classifier with a "Your structures" report** (concept 3, M–L). The base for Puzzles by structure, the Thinking Guide structure card, and later the plan drills. Start with the 5–6 structures from the London and the Caro-Kann.
4. **Positional-mistake Own Puzzles** (concept 4, M). Extends Own Puzzles to quiet errors using `PositionalObservations`, which already exist.
5. **Progress label in Game Review** (concept 2, M). Shows wasted moves in the owner's own games and reuses the development and mobility measures already computed.

The defensive Puzzle sets (`defensiveMove`, `equality`) are the smallest change of all (S) and can come first while the bigger ideas are planned.

## Sources

### Research

- [R1] A. D. de Groot, *Thought and Choice in Chess*, 2nd English ed. 1978; reissued by Amsterdam University Press, 2008. https://www.schweitzer-online.de/en/buch/Groot/Thought-Choice-Chess/9789053569986/A21798287/
- [R2] W. G. Chase and H. A. Simon, "Perception in chess", *Cognitive Psychology* 4(1), 1973. https://doi.org/10.1016/0010-0285(73)90004-2
- [R3] F. Gobet and H. A. Simon, "Templates in chess memory: A mechanism for recalling several boards", *Cognitive Psychology* 31(1), 1996. https://doi.org/10.1006/cogp.1996.0011
- [R4] K. A. Ericsson, R. T. Krampe and C. Tesch-Römer, "The role of deliberate practice in the acquisition of expert performance", *Psychological Review* 100(3), 1993. https://doi.org/10.1037/0033-295X.100.3.363
- [R5] N. Charness, M. Tuffiash, R. Krampe, E. Reingold and E. Vasyukova, "The role of deliberate practice in chess expertise", *Applied Cognitive Psychology* 19, 2005. https://doi.org/10.1002/acp.1106
- [R6] F. Gobet and G. Campitelli, "The role of domain-specific practice, handedness, and starting age in chess", *Developmental Psychology* 43(1), 2007. https://doi.org/10.1037/0012-1649.43.1.159 (open copy: https://bura.brunel.ac.uk/handle/2438/611)
- [R7] A. P. Burgoyne, C. D. Nye, B. N. Macnamara, N. Charness and D. Z. Hambrick, "The impact of domain-specific experience on chess skill: Reanalysis of a key study", *American Journal of Psychology* 132(1), 2019. https://englelab.gatech.edu/articles/2019/Burgoyne_et_al_2019_AJP.pdf
- [R8] J. H. Moxley, K. A. Ericsson, N. Charness and R. T. Krampe, "The role of intuition and deliberative thinking in experts' superior tactical decision-making", *Cognition* 124(1), 2012. https://doi.org/10.1016/j.cognition.2012.03.005
- [R9] M. Bilalić, P. McLeod and F. Gobet, "Why good thoughts block better ones: The mechanism of the pernicious Einstellung (set) effect", *Cognition* 108, 2008. https://doi.org/10.1016/j.cognition.2008.05.005
- [R10] C. F. Chabris and E. S. Hearst, "Visualization, pattern recognition, and forward search: Effects of playing speed and sight of the position on grandmaster chess errors", *Cognitive Science* 27, 2003. https://doi.org/10.1207/s15516709cog2704_3
- [R11] U. Sunde, D. Zegners and A. Strittmatter, "Speed and quality of complex strategic decisions", *PNAS*, 2026. https://doi.org/10.1073/pnas.2531472123 (preprint: https://arxiv.org/abs/2201.10808; LMU press release: https://www.lmu.de/en/newsroom/news-overview/news/complex-decisions-the-faster-the-better-0a3aafcb.html)
- [R12] N. J. Cepeda, H. Pashler, E. Vul, J. T. Wixted and D. Rohrer, "Distributed practice in verbal recall tasks: A review and quantitative synthesis", *Psychological Bulletin* 132(3), 2006. https://doi.org/10.1037/0033-2909.132.3.354
- [R13] H. L. Roediger and J. D. Karpicke, "Test-enhanced learning: Taking memory tests improves long-term retention", *Psychological Science* 17(3), 2006. https://doi.org/10.1111/j.1467-9280.2006.01693.x

### Books

- [B1] Dan Heisman, *The Improving Chess Thinker*, Mongoose Press. https://www.newinchess.com/the-improving-chess-thinker
- [B2] Charles Hertan, *Forcing Chess Moves*, New in Chess, new and extended 4th ed. https://www.newinchess.com/forcing-chess-moves-new-and-extended-4th-edition
- [B3] Alexander Kotov, *Think Like a Grandmaster*, Batsford (English 1971). https://en.wikipedia.org/wiki/Alexander_Kotov
- [B4] Dan Heisman, *Is Your Move Safe?*, Mongoose Press, 2016. https://mongoosepress.com/?p=236
- [B5] Jacob Aagaard, *Grandmaster Preparation: Calculation*, Quality Chess. https://www.newinchess.com/gm-preparation-calculation
- [B6] Mauricio Flores Rios, *Chess Structures: A Grandmaster Guide*, Quality Chess, 2015. https://www.newinchess.com/chess-structures-a-grandmaster-guide
- [B7] Johan Hellsten, *Mastering Chess Strategy*, Everyman Chess, 2010. https://www.newinchess.com/mastering-chess-strategy
- [B8] Mikhail Shereshevsky, *The Shereshevsky Method to Improve in Chess*, New in Chess, 2018. https://newinchess.com/the-shereshevsky-method-to-improve-in-chess
- [B9] Michael Stean, *Simple Chess*, Dover, 2003. https://www.booksamillion.com/p/Simple-Chess/Michael-Stean/9780486424200
- [B10] Andrew Soltis, *Pawn Structure Chess*, Batsford, 2013. https://blackwells.co.uk/bookshop/product/Pawn-Structure-Chess-by-Andy-Soltis/9781849940702
- [B11] Mark Dvoretsky and Artur Yusupov, *Secrets of Positional Play* (School of Future Champions 4), Olms. https://www.schweitzer-online.de/en/buch/Dvoretsky/School-Future-Champions-Secrets-Positional-Play/9783283005184/A17432735/
- [B12] Artur Yusupov, Yusupov's Chess School series, Quality Chess. https://www.simonandschuster.com/series/Yusupovs-Chess-School
- [B13] Aron Nimzowitsch, *My System*. https://en.wikipedia.org/wiki/My_System
- [B14] Jeremy Silman, *How to Reassess Your Chess*, 4th ed. https://www.silmanjamespress.com/shop/chess/how-to-reassess-your-chess-4th-edition/
- [B15] John Watson, *Secrets of Modern Chess Strategy*, Gambit. https://www.newinchess.com/secrets-of-modern-chess-strategy

### Web pages

- [W1] Dan Heisman, "The Secrets to 'Real' Chess", ChessCafe, 1999. https://www.chesscafe.com/text/real.txt
- [W2] Dan Heisman, "Passive vs Basic Hope Chess", Chess.com. https://www.chess.com/article/view/passive-vs-basic-hope-chess
- [W3] Jeremy Silman, "How to Evaluate Chess Positions", Chess.com. https://www.chess.com/article/view/how-to-evaluate-a-position
- [W4] Chess.com lesson course, *Every Pawn Structure Explained* (GM Johan Hellsten). https://www.chess.com/lessons/every-pawn-structure-explained
- [W5] Brian Almeida, review of *Chess Structures: A Grandmaster Guide*, ChessCafe. https://chesscafe.com/book-reviews/chess-structures-a-grandmaster-guide/
- [W6] Lichess Puzzle Themes. https://lichess.org/training/themes
- [W7] Lichess Puzzle Theme names and descriptions (source translation file). https://raw.githubusercontent.com/lichess-org/lila/master/translation/source/puzzleTheme.xml
- [W8] Lichess open database, Puzzle format ("FEN is the position before the opponent makes their move"). https://database.lichess.org/
- [W9] Chess.com lesson course, *Prophylactic Thinking* (GM Artur Yusupov, GM Jan Gustafsson). https://www.chess.com/lessons/prophylactic-thinking
- [W10] Lichess Practice. https://lichess.org/practice

### Videos

- [V1] John Bartholomew, *Chess Fundamentals* playlist. https://www.youtube.com/playlist?list=PLl9uuRYQ-6MBwqkmwT42l1fI7Z0bYuwwO
- [V2] John Bartholomew, "Chess Fundamentals #1: Undefended Pieces". https://www.youtube.com/watch?v=Ao9iOeK_jvU
- [V3] John Bartholomew, "Chess Fundamentals #3: Typical Mistakes". https://www.youtube.com/watch?v=I5o2d9slUCM
- [V4] John Bartholomew, "You Just Blundered. Now What?". https://www.youtube.com/watch?v=fWxNHsK89oQ
- [V5] John Bartholomew, *Climbing the Rating Ladder* playlist. https://www.youtube.com/playlist?list=PLl9uuRYQ-6MCBnhtCk_bTZsD8GxeWP6BV
- [V6] ChessNetwork, "An Introduction to Chess Thinking - Beginner to Chess Master #12". https://www.youtube.com/watch?v=KxdZxKkdmHA
- [V7] ChessNetwork, "STOP before you chop - Beginner to Chess Master #28". https://www.youtube.com/watch?v=xnltKpdtetc
- [V8] Daniel Naroditsky, "SpeedRun" playlist. https://www.youtube.com/playlist?list=PLT1F2nOxLHOcmi_qi1BbY6axf5xLFEcit
- [V9] Hanging Pawns, "Understanding Initiative in Chess". https://www.youtube.com/watch?v=NjjWG0WAhMw
- [V10] Hanging Pawns, "Understanding Space in Chess". https://www.youtube.com/watch?v=FF3aS2L7ZT0
- [V11] Hanging Pawns, *Middlegame Strategy* playlist. https://www.youtube.com/playlist?list=PLssNbVBYrGcAiV9arkX-uqWk0q9S38ETE
- [V12] Hanging Pawns, *Understanding Pawn Structures* playlist. https://www.youtube.com/playlist?list=PLaGCBvWmsWYs
- [V13] Hanging Pawns, *Complete Caro-Kann* playlist. https://www.youtube.com/playlist?list=PLssNbVBYrGcAJBjOdJji-KS_mJyQria96
- [V14] Hanging Pawns, "London System against the early c5 (Benoni setups)". https://www.youtube.com/watch?v=N9CczxstD2g
- [V16] Saint Louis Chess Club, "Three Active Piece Play Puzzles | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=jox_MXoOygE
- [V17] Saint Louis Chess Club, "Retreat! The Power of Backward Moves | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=vysbrt3pJoA
- [V18] ChessNetwork, "The Element of Time in Chess - Beginner to Chess Master #11". https://www.youtube.com/watch?v=c3B34oKM0oI
- [V19] Hanging Pawns, "Understanding pawn structures: Caro-Kann · Road to 2500, Game 60". https://www.youtube.com/watch?v=lQyg6oF4NDc
- [V20] Hanging Pawns, "Understanding the Caro-Kann structure and strategy · Training Game". https://www.youtube.com/watch?v=VLlLBH-inhU
- [V21] Hanging Pawns, "Caro-Kann Defense - Advance Variation in Depth". https://www.youtube.com/watch?v=m9uHKJ1WgbM
- [V22] Hanging Pawns, "Caro-Kann Defense – Exchange Variation (and how to punish it!)". https://www.youtube.com/watch?v=SMIhNIXoMNk
- [V23] Hanging Pawns, "The Minority Attack | Chess Middlegames". https://www.youtube.com/watch?v=IAQife0dSqc
- [V24] Saint Louis Chess Club, "Carlsbad Pawn Structure is Trench Warfare! | Grandmaster Psychology - GM Denes Boros"; see also Hanging Pawns, "Understanding the Karlsbad Structure". https://www.youtube.com/watch?v=4gQ6jLM2Cy8 and https://www.youtube.com/watch?v=njiUMR5yDE8
- [V25] Hanging Pawns, "Isolated Pawn Positions | Chess Middlegames". https://www.youtube.com/watch?v=LV0vbgeRVtY
- [V26] Hanging Pawns, "Caro-Kann, Panov-Botvinnik Attack · Complete Chess Openings". https://www.youtube.com/watch?v=RUBEZ95_BiQ
- [V27] Hanging Pawns, "Risks of the Caro-Kann pawn structure · Training Game". https://www.youtube.com/watch?v=2EEPOzRe-xc
- [V28] Hanging Pawns, "Understanding Pawn Structures: Introduction and Basics of Positional Play (Part 1/30)" and "Closed vs Open Positions (Part 2/30)". https://www.youtube.com/watch?v=sVWwCGrPDDM and https://www.youtube.com/watch?v=5kkRmrN7uHs
- [V29] Hanging Pawns, "Understanding Pawn Structures: Static vs Dynamic Structures (3/30)". https://www.youtube.com/watch?v=XxkyaRMKAvI
- [V30] Hanging Pawns, "Pawn Breakthroughs | Chess Middlegames". https://www.youtube.com/watch?v=ibe2x66VEdQ
- [V31] Hanging Pawns, "The Backward Pawn | Chess Middlegames". https://www.youtube.com/watch?v=McrLMf1fMk8
- [V32] Saint Louis Chess Club, "Pawn Structure #1: Maróczy Bind | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=uVGKrrucJbo
- [V33] Saint Louis Chess Club, "Pawn Structure #2: French Defence | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=lEKwdDwnE90
- [V34] Saint Louis Chess Club, "Pawn Structure #3: King's Indian | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=Sj0iTikq7Ks
- [V35] Saint Louis Chess Club, "Chess Lecture with GM Yasser Seirawan | Pawn Structure - 2012.12.18". https://www.youtube.com/watch?v=yG7zRx-ZpKg
- [V36] Daniel Naroditsky, "Master Class | Learn The London | Chess Speedrun". https://www.youtube.com/watch?v=TSM7CFcJ1L0
- [V37] Daniel Naroditsky, "London System Unveiled | A Comprehensive Analysis". https://www.youtube.com/watch?v=RzfG5SfKRak
- [V38] Daniel Naroditsky, "Master Class | Caro-Kann Defense | Chess Speedrun". https://www.youtube.com/watch?v=fz9td9L2uIo
- [V39] Hanging Pawns, "Color Complexes in Chess: Gain a positional advantage by understanding weak squares". https://www.youtube.com/watch?v=FVc2QzypHh8
- [V40] Saint Louis Chess Club, "Chess Prophylaxis | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=5P8CSC0w6Is
- [V41] Saint Louis Chess Club, "Prophylaxis: Chess Prevention | Strategy Session - WGM Sabina Foisor". https://www.youtube.com/watch?v=GIQx0UFTjPA
- [V42] Hanging Pawns, "Static vs Dynamic Weaknesses | Chess Middlegames". https://www.youtube.com/watch?v=3P-lxRTNcPM
- [V43] Saint Louis Chess Club, "Identifying and Controlling Key Squares | Strategy Session with Jonathan Schrantz". https://www.youtube.com/watch?v=YVBxUIDoy5Q
- [V44] ChessNetwork, "What are Chess Holes? - Beginner to Chess Master #13". https://www.youtube.com/watch?v=dKUG7qm4ZkM

### Not verified, left out or only mentioned

- Gobet and Jansen, "Training in chess: A scientific approach": only an unofficial copy was found, so it is not cited.
- Heisman's *Novice Nook* column: no free article titled for the blunder check could be confirmed; his ChessCafe and Chess.com articles [W1][W2] are cited instead.
- GM Igor Smirnov's public videos: no specific video on blundering or the worst piece could be confirmed, so none is linked. His principles already appear, in original words, in the Thinking Guide ([thinking-guide](../specs/thinking-guide.md)).
- The exact sections of Lichess Practice and Lichess pawn-structure studies: Lichess refused automated fetches, so these come from search results [W10].
