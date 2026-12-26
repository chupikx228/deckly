# Design work still outstanding

The chat-first redesign in [`redesign.md`](redesign.md) covered every screen that had a
mockup. This document covers what it did not: the screens nobody drew, which therefore
still carry the pre-redesign look, plus the smaller inconsistencies that survived.

Audited on 2026-12-20 against the running app on an iPhone 17 Pro simulator, not from
memory. Everything below was seen on screen and traced back to the code.

## Scope

| Screen       | Mockup | State                                  |
| ------------ | ------ | -------------------------------------- |
| Chat         | yes    | done                                   |
| Decks        | yes    | done                                   |
| Progress     | yes    | done                                   |
| Settings     | yes    | done                                   |
| Attach sheet | yes    | done                                   |
| Tab bar      | yes    | done                                   |
| Gallery      | n/a    | developer showcase, not product design |

## 0. History drawer (done 2026-12-20)

Rebuilt against `project/History.dc.html` rather than by eye. Two classes of fix.

The first was systematic: the mockup is written in CSS pixels, and NativeWind resolves `rem`
against 14, so every Tailwind spacing class in the drawer was landing at 0.875x the value the
mockup asked for — the status tile was 31.5pt instead of 36, the row radius 14 instead of 16,
its padding 8.75 instead of 10. Anywhere a mockup gives a pixel value, write it as an
arbitrary class (`h-[36px]`) or a style number, never as a scale step. This is the same trap
`redesign.md` records for `IconButton`.

The second was the layering. The mockup does not put the drawer over the chat; it pushes the
chat 316pt to the right, rounds its left edge by 40 and drops a `-12px 0 40px rgba(0,0,0,0.18)`
shadow on it, with the drawer revealed underneath. That cannot be done from inside the chat
screen, because the tab bar is rendered by the navigator above it and would stay behind. The
drawer therefore moved to `widgets/chat-history`, which wraps the whole `<Tabs>` tree in
`tabs-layout.tsx`, and the thread selection it needs moved down to `features/chat-thread` so
both the screen and the widget can read it.

Two things that fell out of dropping `Modal`: the hardware back button needs an explicit
`BackHandler`, and the push spring needs `ReduceMotion.System` passed by hand, which the old
`SlideInLeft` entering animation gave for free.

Still off-spec and deliberately left: the new-chat glyph is 26pt because `IconButton` sets one
size for the whole app, where the mockup draws 21; section headers are 12pt against the
mockup's 13, which the type scale has no step for.

## 1. Study session

`screens/study`. This is the screen the app is opened for every day and the only one that
visibly belongs to a different product than the rest.

### The duplicated reveal label is a defect, not a taste call

[`study-screen.tsx:152`](../../frontend/apps/mobile/src/screens/study/ui/study-screen.tsx)
passes `revealLabel` into `FlipCard`, which renders it as grey caption text at the bottom of
the card, and [line 161](../../frontend/apps/mobile/src/screens/study/ui/study-screen.tsx)
renders a `Button` with the same `t('session.showAnswer')`. The user sees "Show answer"
twice, one above the other. One of the two has to go — the button is the one that reads as
an affordance, so the caption inside the card is the one to drop.

### The header has no progress indicator

The session header is a caption reading `1 of 20` and a caption reading `Close`. Everywhere
else the app signals progress with a bar: the build card in chat, the streak row on
Progress. A session is the one place where "how much is left" is the question the user is
actually asking, and it is the one place answered with bare text. `Close` as plain text is
also the only tap target in the app that looks like a label.

### The card is mostly empty space

`FlipCard` fills the available height and centres a short question in it, so a one-line
front is a full-screen white rectangle with six words in the middle. Fine for a paragraph of
cloze text, wrong for the vocabulary pairs the generator mostly produces. The card should
size to its content with a floor, not claim the screen.

### The rating buttons are the wrong language

`RatingBar` renders four `bg-rating-*` pressables filling the width edge to edge. The colour
tokens themselves are right and are shared with `profile/ui/grade-breakdown.tsx`, so the
palette is not the problem — the treatment is. Four saturated solid blocks is the only place
in the app where colour is used as a surface rather than as an accent; Progress uses the same
four tokens as small dots against a neutral card. Whatever the four controls become, they
should pick up the rounded, mostly-neutral language used by every other control, and the
interval caption under each label should survive the change — it is genuinely useful.

There is no mockup for any of this. Either it gets drawn, or it gets built by analogy with
Progress and the chat composer, which between them already establish every pattern it needs.

## 2. Session summary

`screens/session-summary` is 68 lines: a display title, one card holding reviewed count,
accuracy and duration, and a Back-to-deck button. Accuracy is hidden when the session had no
reviews, which is correct but means the screen can render with two lines of content.

It is not wrong, it is unfinished. The end of a session is the natural place for the
per-rating breakdown, and `profile/ui/grade-breakdown.tsx` already renders exactly that from
the same data. Reusing it here is the obvious move and costs nothing new.

## 3. Note editor

`screens/note-editor` is built from the current components — card-type options with radios,
`TextField`, preview card, primary button — and reads as part of the app.

The one thing left is the `overline` text variant: uppercase, letter-spaced, muted. It gives
the editor `CARD TYPE`, `FRONT`, `BACK`, `PREVIEW`, and nothing in the redesigned screens
uses that style — Settings groups its rows under sentence-case headings. `overline` now
survives in exactly three places: `shared/ui/text-field.tsx` (so every labelled field
inherits it), `note-form.tsx`, and the gallery. Deciding what a field label looks like is a
design-system call, not a note-editor call, so it belongs in `shared/ui/text.tsx`.

## 4. Not design problems

Listed here so they are not mistaken for one.

- **`/wizard` is dead.** `app/wizard.tsx` imports `CreateDeckScreen` and `ROUTE.WIZARD` is
  still in `shared/config/routes.ts`, but nothing in the UI navigates there. That is five
  files and 319 lines of pre-redesign screen reachable only by deep link.
- **`screens/generation` is alive.** It backs `/generation/[jobId]`, the review-before-saving
  screen, which was redesigned. Do not delete it with the wizard.
- **`screens/gallery`** is a component showcase for development, reachable at `/gallery`.
  It has no product design and does not need one.
- **Two orphaned hooks** — `useRecentDeckSummaries` and `useDueCardCount` — outlived the
  deleted home screen.

## 5. Still blocked on the backend

Unchanged from [`redesign.md`](redesign.md#what-the-backend-does-not-support): the Clarify
step has no endpoint, Confirm cannot show a topic breakdown or a sample card, and Generating
cannot show a ready-cards strip, an ETA or a source count. Widgets need a native extension.
A `ru → es` translation direction is not expressible while the contract carries a single
`language` field.

## Order of work

1. The duplicated "Show answer" — a one-line deletion, and it is a visible bug.
2. The study session as a whole — progress indicator, card sizing, rating controls.
3. The summary's rating breakdown, reusing `grade-breakdown`.
4. The `overline` decision in `shared/ui`.
