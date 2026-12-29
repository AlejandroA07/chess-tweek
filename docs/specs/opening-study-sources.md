# Public Lichess studies for the London System and the Caro-Kann Defense

Researched on 2026-11-29 for Stage 10 Part 4, "Study this variation": a starter list of public Lichess studies for the owner's London System (White) and Caro-Kann Defense (Black), at about 1300 rapid.

**Status:** The starter list was removed from the app on 2026-12-27 ([My Openings](my-openings.md), rule 8). The rest of this document records how it was chosen. It was approved by the owner on 2026-11-30 (see "Owner decision" below) and built. The "Study this variation" page was removed on 2026-12-28; studies show in the Explorer (`docs/specs/explorer.md`). Since 2026-12-26 a saved study keeps its side lines too (`docs/specs/study-side-lines.md`).

## Owner decision (2026-11-30)

The starter list is these nine studies, numbered as in section 1:

- London: 1 "Ideas in the London System" (KjivNw7F), 2 "The Mighty London System!" (HM0m7zRB), 4 "Tips for London System" (NboFy7hm), 5 "Key to the London System!" (K4oR74Te), and 6 the Jobava London study (xIlJj2fw), kept because the owner may take up 2.Nc3.
- Caro-Kann: 1 the ChessDojo study (8isfzJc8), 2 FM Mr_Penings (PDVt7Kbh), 3 Northern05 (JgYRYH3Q), and 5 Kampfschach's "Greatest Caro Kann: Living Repertoire" (8Uztu7Xx). The owner added Kampfschach on 2026-11-30 because it is the most complete and most explained Caro-Kann study: its size does not clutter the app, since studies show only at the positions they cover, and the app can refresh the saved copy when the study changes.

Not in the starter list: London 3 (davidharoldchess, uneven chapters), and Caro-Kann 4 (MSHARK19, unusual repertoire choices). The owner can still add any study by link.

Answers to section 4:
- Questions 1 to 5 need no answer. Studies attach to the positions they cover, so a study about a line the owner does not play is simply never shown.
- Question 6: untitled authors are acceptable.
- Question 7: keep Kampfschach in the starter list.
- Question 8: the app sends the User-Agent `chess-tweek (personal local app)`, with no contact email.

## Main finding

There are many well-liked public English studies for both openings. Few are by titled players. For the Caro-Kann, the best candidates are a ChessDojo study written for players under 2000, with GM Jesse Kraai listed as a member, and a repertoire by FM Mr_Penings. Among the most-liked London studies, none by a titled author was found. The London proposal therefore relies on popular, well-annotated studies by untitled authors, and says so for each one.

Every proposed study below was downloaded through the official PGN export, `GET /api/study/{id}.pgn`, on 2026-11-29. Its name, chapters and annotator come from that export. Like counts come from the Lichess study search sorted by popularity ([London System](https://lichess.org/study/search?q=London+System&order=popular), [page 2](https://lichess.org/study/search?q=London+System&order=popular&page=2), [Caro-Kann](https://lichess.org/study/search?q=Caro-Kann&order=popular)), read the same day. On a study page this number is the "Like" counter (checked on [8isfzJc8](https://lichess.org/study/8isfzJc8)). Created and updated dates come from `GET /api/study/by/{username}`. Author titles and account status come from `POST /api/users`.

"Prose words" is a rough count made for this research: the words inside PGN comments, after removing drawing commands such as `[%cal ...]`. It only shows whether a study explains or just lists moves. It does not measure quality.

The two main lines covered by a study are its two openings. The app attaches studies to positions, so each entry lists the move sequences its chapters start from.

## 1. Proposed starter list

### London System (White)

**1. Ideas in the London System**, by FunnyAnimatorJimTV (no title; rapid 2245 on the account). [lichess.org/study/KjivNw7F](https://lichess.org/study/KjivNw7F)
- 16 chapters, about 5,200 prose words, 26,800 likes. Created 2018-03-22, updated 2024-12-04.
- Lines: 1.d4 d5 2.Bf4 Nf6 3.e3 main ideas, including the early Nf3 and ...c5/...Qb6 problem. 2...c5 (Steinitz Countergambit) with a kingside attack. A ...e6/...c6 attacking game. Sacrifice patterns after ...Bd6 Bg3. Then one chapter per Black setup: ...d5 with ...c5; King's Indian (2...g6 3.Nc3 with e4); Grünfeld; copycat 2...Bf5 with 3.c4; Benko (2...c5 3.d5 b5); Benoni (2...c5, including 3.e3 Qb6 4.Nc3 Qxb2 5.Nb5); Old Benoni (1...c5). The book ends with an anti-London chapter for Black, a quiz, and a "What now?" chapter on 2.Nf3 Nf6 3.Bf4 c5 ... 5...Qb6 6.dxc5.
- Why: the most-liked idea-based London study, with real explanations in every chapter, aimed at plans rather than memory.
- Limits: the author is untitled. The Dutch chapter leaves the London for 1.d4 f5 2.e4 (Staunton Gambit). At least three other public studies have the same chapter names in search results (El9igr12, XTb6hySt, lwahBieP), so they look like copies. Attach this original, not the copies.

**2. The Mighty London System!**, by george_mcgeorge (no title; rapid 2240). [lichess.org/study/HM0m7zRB](https://lichess.org/study/HM0m7zRB)
- 10 chapters, about 7,000 prose words, 6,492 likes. Created 2020-07-23, updated 2024-12-04.
- Lines: setup after 1.d4 Nf6 2.Bf4 d5, with ...c5 and ...g6 sidelines. A long King's Indian chapter (2...g6 3.Nc3 Bg7 4.e4). 2...c5 lines ("London: A Draw!?"). The Rapport-Jobava London. A trap after 2...h5. A tactic after 1.d4 Nf6 2.Nf3 e6 3.Bf4. A pin after 2...Nf6 3.e3 e6. Greek Gift ideas (only 25 words).
- Why: the most prose of the London candidates. Strong on the King's Indian setup and on tactics that arise from normal London positions.
- Limits: untitled author. Several chapters teach single tricks rather than a full repertoire.

**3. London System Repertoire**, by davidharoldchess (no title; rapid 1832). [lichess.org/study/2EaSmZtz](https://lichess.org/study/2EaSmZtz)
- 18 chapters, about 3,100 prose words, 2,625 likes. Created 2018-05-18, updated 2024-11-30.
- Lines: basics. ...d5/...e6 in two parts. ...d5/...c5, including 2.Nf3 Nf6 3.Bf4 c5 ... Qb6 Qb3. King's Indian and Grünfeld with Nf3, e3, Be2. Benoni (2...c5 3.c3 Qb6 4.Qb3). Old Benoni. An alternative c4 setup. ...cxd4 exd4. ...Ne4. 2...Bf5 with Bd3. Then five "Anti-London" chapters: 2...c5 with ...Qb6 and ...Qxb2, the Horwitz with ...g5 and ...h5, 2...Bg4, 2...e5, and 1...Nf6 2.Bf4 c5.
- Why: the clearest repertoire layout by Black setup, so it maps well to positions.
- Limits: untitled author. Uneven: "Stonewall London" has no moves or text, "London vs Benoni" has 5 words, and "Anti-Londons Part 4" and "Part 5" are moves only.

**4. Tips for London System**, by FunnyAnimatorJimTV. [lichess.org/study/NboFy7hm](https://lichess.org/study/NboFy7hm)
- 8 chapters, about 1,950 prose words, 3,302 likes. Created 2018-04-15, updated 2024-12-02.
- Lines: typical mistakes. Two "early Nf3" examples (1.d4 d5 2.Nf3 and 2.Bf4 c5 3.e3 Nc6 4.c3 Qb6). The pawn pyramid against King's Indian setups (2...g6 3.Nc3 with e4 and Qd2). Failing to stop ...e5 after ...Bd6 Bg3 Bxg3 hxg3. A Modern (1...g6) game. The Benoni. The "...c6 and ...g5" setup with ...Qb6.
- Why: built around mistakes, which suits a 1300 player. It complements study 1 by the same author.
- Limits: short. Some of it overlaps with study 1.

**5. Key to the London System!**, by mAtteoYOsef07 (no title; rapid 1819). [lichess.org/study/K4oR74Te](https://lichess.org/study/K4oR74Te)
- 56 chapters, about 6,100 prose words, 4,517 likes. Created 2026-05-07, updated 2026-09-25.
- Lines: Section 1 covers setups against ...d5 (mainly the 2.Nf3 Nf6 3.Bf4 order), King's Indian (2...g6 3.Nc3), Queen's Indian (2...e6 3.Nf3 b6), Benoni (2...c5), Dutch, and Chigorin (2...Nc6 3.Bf4 Bg4). Section 2 has 8 patterns: Qb3 against ...Qb6, Bg3 against ...Bd6, h3 against ...Be7, c4 against ...Bf5, Ne5 and f4, Bxh7+, and dxc5 against ...e5. Section 3 has 5 traps, Section 4 has 4 games, and Section 5 has alternatives: the Jobava, the 2.Bf4 order against 2...Nf6 and 2...c5 (3.dxc5), and Benoni options. Section 6 shows Black's ways to counter the London.
- Why: recent, and well organised by setup and pattern. The pattern chapters start at the exact positions where a London player has to choose.
- Limits: untitled author. Long. Many chapters are 30 to 100 words. Many pattern chapters start from a set position, not from move 1.

**6. Jobava-London System (Rapport-Jobava System) - Condensed Version**, by A_Dragon_Riding_King (no title; rapid 1902), with Shreksify also named as an annotator. [lichess.org/study/xIlJj2fw](https://lichess.org/study/xIlJj2fw)
- 25 chapters, about 6,200 prose words, 2,318 likes. Created 2022-12-10, updated 2025-03-12.
- Lines: 1.d4 d5 2.Nc3 Nf6 3.Bf4 (Jobava London) against ...e6 and ...a6. Anti-Slav. King's Indian, Pirc and Grünfeld. Benoni. Dutch. Queen's Indian, Nimzo and English Defence. Englund Gambit. Tips, middlegame plans with f3, g4 and h4 against ...Bf5, and example games (Nakamura–Giri, Carlsen–Xiong, Rapport–Getz, Radjabov–Anton Guijarro, Jobava–Yudin).
- Why: the most-liked Jobava study, with substantial prose. Propose it only if the owner plays 2.Nc3 (see the open questions).
- Limits: untitled authors. It is a condensed version of Shreksify's full repertoire ([HaFTAegs](https://lichess.org/study/HaFTAegs), seen in search only, not downloaded).

### Caro-Kann Defense (Black)

**1. Learn the Caro-Kann like a BOSS**, by NoseKnowsAll (no title on the account; rapid 2508), for the ChessDojo Training Program. The search card lists GM jessekraai as a member, and several chapters carry the annotator "Jesse". [lichess.org/study/8isfzJc8](https://lichess.org/study/8isfzJc8)
- 26 chapters, about 3,900 prose words, 2,017 likes. Created 2023-12-06, updated 2024-12-03.
- Its introduction says: "This study is designed for lichess players rated below 2000. It is organized into 6 sections", and "The emphasis is on understanding, not memorizing!"
- Lines: Section 1 is the main line, 3.Nc3 (or 3.Nd2) dxe4 4.Nxe4 Nf6, the Tartakower with 5.Nxf6+ exf6. The study says "There are three acceptable moves from this position (Nf6, Bf5, Nd7) ... but the Dojo recommends Nf6." It includes the Two Knights 2.Nc3 d5 3.Nf3 dxe4 4.Nxe4 Nf6. Section 2 is the Advance, 3.e5 Bf5 4.Nf3, with the Tal trap and a Capablanca endgame. Section 3 is the Panov, 3.exd5 cxd5 4.c4, with a Karpov game against the isolated pawn. Section 4 is the Exchange without 4.c4, with Artemiev's minority attack. Section 5 is the Fantasy, 3.f3 with ...Qb6 or ...e6. Section 6 is the Hillbilly, 2.Bc4. Each section has sparring positions, traps and model games.
- Why: written for the owner's rating range, with GM involvement and the clearest teaching method of the candidates.
- Limits: it recommends 4...Nf6, not the Classical 4...Bf5. Several chapters are interactive "gamebook" chapters (`ChapterMode "gamebook"`) and start from a set position. Sparring chapters have about 19 words each.

**2. Caro-Kann Defense Repertoire**, by FM Mr_Penings. [lichess.org/study/PDVt7Kbh](https://lichess.org/study/PDVt7Kbh)
- 38 chapters, about 3,800 prose words, 9,837 likes. Created 2020-07-28, updated 2024-12-03.
- Lines: 5 themes. Sidelines: 2.c4 (Accelerated Panov, then Panov-Botvinnik), 2.Nc3 and 3.Nf3 with 3...Bg4 (Two Knights), 2.f4, 2.d3 (King's Indian Attack), and a 3.Nc3 dxe4 4.Bc4 gambit. Main lines: Fantasy 3.f3 Qb6; Classical 3.Nc3 or 3.Nd2 dxe4 4.Nxe4 Bf5 in four parts (5.Nc5, 5.Ng3 Bg6 6.h4 h6 lines); Advance 3.e5 Bf5 against 4.Nc3 (Van der Wiel), 4.h4 (Tal), 4.g4 and 4.Nf3 (Short); Exchange 3.exd5 cxd5 4.Bd3. Then 11 annotated games (Capablanca, Petrosian, Karpov, Anand, Nakamura, Artemiev and others).
- Why: the only titled author found writing a Black Caro-Kann repertoire. It covers the mainstream 4...Bf5 and 3.e5 Bf5 lines, plus annotated model games.
- Limits: chapters are short, mostly 60 to 200 words. Four section-divider chapters have no content.

**3. Study the Caro-Kann**, by Northern05 (no title; rapid 941). [lichess.org/study/JgYRYH3Q](https://lichess.org/study/JgYRYH3Q)
- 30 chapters, about 4,700 prose words, 3,219 likes. Created 2019-03-19, updated 2024-12-04.
- Lines: Classical 4...Bf5 (basics and in depth), Karpov 4...Nd7, Bronstein-Larsen 5...gxf6, Advance 3.e5 Bf5 (569 words), Fantasy, Exchange, Korchnoi 5...exf6, and Two Knights. It also covers about 15 rarer lines: Finnish, Breyer, Edinburgh, Forgacs, Modern 3.Nd2 g6, Caveman, Apocalypse, Goldman, Panov-Botvinnik, Accelerated Panov, von Hennig, Masi, Euwe, Gurgenidze, Labahn and Hillbilly.
- Why: the widest coverage, so it can attach to many sideline positions where the main studies say nothing.
- Limits: an encyclopedia, not a repertoire. The author's account shows a low rating. Several sideline chapters have under 50 words.

**4. WIN with the Caro-Kann!**, by MSHARK19 (no title; rapid 2301). [lichess.org/study/EMa4kq6F](https://lichess.org/study/EMa4kq6F)
- 21 chapters, about 3,700 prose words, 2,669 likes. Created 2024-06-21, updated 2026-10-21.
- Lines: Advance 3.e5 c5 (Botvinnik-Carls), against 4.c3, 4.dxc5, 4.dxc5 Nc6 5.f4, and 4.Nf3. Exchange with minority-attack plans. Panov 4.c4 Nf6 5.Nc3. 3.exd5 cxd5 4.Nf3. Classical 3.Nc3 dxe4 4.Nxe4 Nf6, against 5.Nxf6+, 5.Ng3 h5, 5.Ng5, and 3.Nd2. Fantasy 3.f3 e5. Two Knights 2.Nc3 d5 3.Nf3 Bg4 4.h3 Bxf3.
- Why: explained chapters for every main White try, and recently updated.
- Limits: untitled author. It uses non-standard names ("Push", "Take" and "Defend" variations). Its repertoire choices (3...c5, 4...Nf6, 3...e5) differ from the more common 3...Bf5 and 4...Bf5. Some chapters start from a set position.

**5. Greatest Caro Kann: Living Repertoire**, by Kampfschach_Official (a team account, no title). [lichess.org/study/8Uztu7Xx](https://lichess.org/study/8Uztu7Xx)
- 64 chapters, about 109,000 prose words, 2,255 likes. Created 2026-10-22, updated 2026-11-08.
- Its introduction says it covers "20 core and 12 extra opening chapters, 11 middlegame plans and 16 model games", and that "Every critical line was checked against Stockfish and Lc0."
- Lines: Exchange with a ...g6 setup, Advance (Short, Botvinnik-Carlsbad, Van der Wiel, Tal 4.h4, Bayonet 4.g4), Classical (Capablanca 4...Bf5, Tartakower/Korchnoi, Bronstein-Larsen, Karpov), Two Knights (Tartakower, Karpov, Mindeno 3...Bg4), Panov (...g6 or ...e6), Accelerated Panov, Fantasy 3...dxe4 4.fxe4 e5, 2.d3 systems, and sidelines.
- Why: the most complete and most explained Caro-Kann study found. It covers both 4...Bf5 and 4...Nf6.
- Limits: only about five weeks old, and its author is not a titled player. Some chapters have the annotator "Original analysis, engine-verified" rather than a person. The PGN export is about 946 KB, much larger than any other candidate. Treat it as provisional and check it again before relying on it.

## 2. Checked and not proposed

All of these exist and were seen in the popular searches linked above. The prose counts are for those downloaded through the API.

London:
- [The London System](https://lichess.org/study/vIEKP8t3), LeninPerez: the most liked (28,034), but only 9 chapters and about 1,150 words at beginner level. The author's profile says "I'm not a chess master". The same author's [10 Ideas in the London System](https://lichess.org/study/3BVIwOfg) (about 1,280 words) and [The London System | For Beginners](https://lichess.org/study/p1pdMu9b) (about 1,030 words) are also short. Possible as a gentle introduction if the owner wants one.
- [LONDON SYSTEM(full guide)](https://lichess.org/study/2JswFuVw), GiftyOliver: about 520 words over 14 chapters, mostly named just "London System". Its PGN is dated 2026-11-10, so it is very new.
- [The London System - Complete Repertoire](https://lichess.org/study/l2k2wax3), ShreksGonGiveItToYa: 45 chapters, about 20,000 words. Very long, and it overlaps the proposed studies. A fallback if a deeper repertoire is wanted.
- [London System](https://lichess.org/study/17XtK3x9), caelT8 (about 1,360 words); [An In-Depth London System](https://lichess.org/study/6DKBBTlK), Alihene2 (about 1,040 words); [London System](https://lichess.org/study/onMZAP6L), RedHotP4wn (about 1,000 words, focused on Ne5 attacks against ...Bd6 and ...Be7). All short; better ones cover the same lines.
- [Gothamchess: Beat (Agadmator's) Anti-London system](https://lichess.org/study/hIT30Rpj), kaiphoenix: a transcription of a video, not original analysis.
- [Anti-London | Crazy Knight Attack](https://lichess.org/study/rxrdqKAi), FM CheckRaiseMate: titled, but written for Black against the London. Seen in search only, not downloaded.
- [Ideas in the London System](https://lichess.org/study/El9igr12) and other studies with the same name: apparent copies of the proposed study 1.
- [Best Begginer Openings](https://lichess.org/study/eHc9N1g5): a study of several openings.

Caro-Kann:
- [Caro-Kann Defense](https://lichess.org/study/jtlLwUvh), LeninPerez: the most liked (51,412), but only 7 chapters and about 990 words. Three chapters start from a set position. An overview only.
- [The Caro-Kann Defense](https://lichess.org/study/Sw1lC13A), heyucatchthis: 21,341 likes, 8 chapters, about 1,550 words, including the Two Knights and the Fantasy. The author's account is closed (`"disabled": true` from `POST /api/users`), so the author link would lead to a closed account.
- [How to CRUSH the Caro Kann](https://lichess.org/study/RHQLcFIb), IM EricRosen: titled, but written from White's side (Two Knights traps) and almost all moves (about 76 words).
- [The Ultimate Caro-Kann Guide](https://lichess.org/study/0GXt5HCh), MarshallG_Chess: 19 chapters, about 2,300 words. Most chapters after the first four have under 120 words.
- [The Caro Kann Defence: Complete Repertoire](https://lichess.org/study/ZziYzSGs), ShreksGonGiveItToYa: 58 chapters, about 29,000 words. Strong, but it overlaps with proposed study 5. A fallback with a longer history (the search card shows "4 years ago").
- [Caro-Kann](https://lichess.org/study/VJb8YgoJ), Hairy_poppins (Exchange, Panov and Tal only, about 1,260 words); [Crush With the Caro Kann!](https://lichess.org/study/Urz9YRrf), mohnish1234 (about 800 words); [Caro-Kann defence](https://lichess.org/study/pxThshmj), EverGiven (about 1,190 words). All short.
- [Crush with Caro-Kann!](https://lichess.org/study/0cMNSvId), ItzShuja: the PGN export returned HTTP 403, so the app could not fetch it.
- [Caro-Kann Defense](https://lichess.org/study/ZCPaIb70), NonchalantNinja, and [Advanced Caro](https://lichess.org/study/1FPEx9gb), NoseKnowsAll: seen only, not downloaded.

## 3. What the app depends on

### Lichess API

- **Export a study:** `GET https://lichess.org/api/study/{studyId}.pgn`. "If not [authenticated], only public (non-unlisted) study chapters are read." Options: `clocks`, `comments`, `variations` (all on by default) and `orientation` (off by default). A `HEAD` request on the same path returns only the headers, "including `Last-Modified`", which lets the app check for changes without downloading again. One chapter: `GET /api/study/{studyId}/{chapterId}.pgn`. Sources: [Lichess API, Studies](https://lichess.org/api#tag/Studies), from the published specs [api-study-studyId.pgn.yaml](https://github.com/lichess-org/api/blob/master/doc/specs/tags/studies/api-study-studyId.pgn.yaml) and [api-study-studyId-chapterId.pgn.yaml](https://github.com/lichess-org/api/blob/master/doc/specs/tags/studies/api-study-studyId-chapterId.pgn.yaml).
- **List a user's studies:** `GET https://lichess.org/api/study/by/{username}` streams ndjson with `id`, `name`, `createdAt` and `updatedAt`, public studies only without a login ([spec](https://github.com/lichess-org/api/blob/master/doc/specs/tags/studies/api-study-by-username.yaml)). Note: many studies in this list show an `updatedAt` between 2024-11-30 and 2024-12-04. That may be a site-wide change, not an author edit. This is an inference and was not checked.
- **Rate limits:** "Only make one request at a time. If you receive an HTTP response with a 429 status, you have exceded one of the rate limits. In most cases, waiting one minute before retrying will be sufficient" ([API introduction, from the spec](https://github.com/lichess-org/api/blob/master/doc/specs/lichess-api.yaml)). This research made about 40 sequential API requests with 2-second pauses and received no 429.
- **User-Agent:** "All requests going to lichess.org MUST include a `User-Agent` header with your website URL, or the name of your application, or a contact email." Requests without one "may be rejected or rate limited" ([same source](https://github.com/lichess-org/api/blob/master/doc/specs/lichess-api.yaml)). The app needs a User-Agent the owner approves.
- **Export can be refused:** a study's owner controls "Share & export" and "Allow cloning" (`shareable` and `cloneable` in [lila Settings.scala](https://github.com/lichess-org/lila/blob/master/modules/study/src/main/Settings.scala), labels in [study.xml](https://github.com/lichess-org/lila/blob/master/translation/source/study.xml)). The export of 0cMNSvId returned 403 with an HTML page. That this setting caused it is an inference. The app must handle 403 and 404 as "not available", not crash.
- **Search is not usable from the app:** the search page and topic pages returned a Cloudflare "Just a moment..." challenge to a plain HTTP client on 2026-11-29, while the API answered normally. Adding studies by link, as decided, avoids this.
- **PGN details the importer must handle (observed in the exports):** chapters can start from a set position (`[FEN ...]` and `[SetUp "1"]`), so attaching a chapter to a position must use the FEN, not only move numbers. Comments contain drawing commands (`[%cal ...]`, `[%csl ...]`) and contributor credits (`[%anno ...]`). Some chapters are `ChapterMode "gamebook"`. The `Annotator` header is a profile URL or free text. Export sizes ranged from 6 KB to 946 KB.

### Terms of service and attribution

From the [Lichess Terms of Service](https://lichess.org/terms-of-service), "Last Modified: Saturday 01 August 2026":
- Authors keep their rights: "You retain your rights in any content you submit to or through our website or services."
- The licence that authors grant goes to Lichess: "you grant us a worldwide, non-exclusive, royalty-free license (with the right to sub-license that content), with or without attribution". The terms read for this research do not give a licence for study content to other people.
- Use of Lichess services: "You can use our services for your own personal or commercial use, such as in your own applications, projects, research, or products." Services include "API access, content, game databases". Use is subject to the "Licenses" section, and "different licenses may apply to different services".
- The "Licenses" section names AGPL for the Lila code, and says "Anyone intending to use or replicate the website and services should do their own research". It names no licence for user studies.
- On reliability: "we cannot guarantee the completeness, accuracy, or reliability of any content submitted."

What this means for the app, stated plainly and not as legal advice: studies are not under an open content licence like CC0 or CC BY-SA. Copyright stays with each author. Showing a linked study, saved locally for personal use, depends on the terms' permission to use Lichess services in one's own applications, and on the author's own share and export setting. It does not depend on any licence from the author. That supports the existing decisions: show the author and a link, fetch only when asked, save only in the local database, and never commit study content to the repository. Use the PGN `Annotator` header and the study URL as the attribution.

### Wikibooks "Chess Opening Theory"

- URL pattern: `https://en.wikibooks.org/wiki/Chess_Opening_Theory/` followed by the moves joined by `/`, with spaces as `_`. For example, `1._d4/1...d5/2._Bf4`. These pages exist (checked with the MediaWiki query API on 2026-11-29):
  - [1. d4 d5 2. Bf4](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...d5/2._Bf4) (last edited 2026-11-13)
  - [1. d4 Nf6 2. Bf4](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...Nf6/2._Bf4) (last edited 2025-07-18)
  - [1. d4 d5 2. Nf3 Nf6 3. Bf4](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...d5/2._Nf3/2...Nf6/3._Bf4) (last edited 2025-07-24)
  - [1. e4 c6](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4/1...c6) (last edited 2026-03-08)
  - [1. e4 c6 2. d4 d5](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4/1...c6/2._d4/2...d5) (last edited 2026-04-24)
  - [1. e4 c6 2. d4 d5 3. e5](https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4/1...c6/2._d4/2...d5/3._e5) (last edited 2026-07-21)
- Licence: the Wikibooks site information reports "Creative Commons Attribution-Share Alike 4.0" ([siteinfo API](https://en.wikibooks.org/w/api.php?action=query&meta=siteinfo&siprop=rightsinfo&format=json), [licence](https://creativecommons.org/licenses/by-sa/4.0/)). Attribution and a link back are needed when the app shows these pages.
- The pages are short, from about 900 to 6,400 bytes of wikitext. Expect brief notes, not full theory.

## 4. Open questions for the owner

1. **Classical Caro-Kann:** do you play 4...Bf5 or 4...Nf6 after 3.Nc3 dxe4 4.Nxe4? FM Mr_Penings and Northern05 teach 4...Bf5. The ChessDojo study and MSHARK19 teach 4...Nf6. Kampfschach covers both.
2. **Caro-Kann Advance:** 3...Bf5 (most studies) or 3...c5 (MSHARK19)?
3. **Jobava London:** do you play 2.Nc3? If not, drop London study 6.
4. **London move order:** do you play 2.Bf4 first, or 2.Nf3 then Bf4? Studies 1 to 4 mostly use 2.Bf4. Study 5 mostly uses 2.Nf3.
5. **Sidelines you meet often:** for example the King's Indian setup against the London, the Two Knights or the Fantasy against the Caro-Kann, or 2...c5 with ...Qb6 and ...Qxb2. If one comes up often, a focused study could be added.
6. **Untitled authors:** are popular, well-explained studies by untitled authors acceptable, given that almost no titled London studies were found?
7. **Very large studies:** keep Kampfschach's study (about 946 KB, five weeks old) in the starter list, or wait for it to settle?
8. **User-Agent:** what name or contact should the app send to Lichess, given that a User-Agent is required?
