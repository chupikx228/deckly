# Redesign: chat-first deck creation

Status: planning, nothing implemented yet. This file is the shared plan — what the
redesign is, what has already been decided, and what each decision costs. Read it
together with the guide for whatever area you are changing.

Design source: the "Deckly — чат-создание колоды и liquid glass таб-бар" artifact,
nine screens plus the `TabBar`, `Composer`, `Widgets` and `WidgetSet` components.

## What changes

The app stops being a form and becomes a conversation.

Today: fill in a wizard, press Generate, watch a progress screen, review the result.
After: type a topic or attach a file → the assistant asks one or two clarifying
questions → it shows a deck plan → cards are built only once the user presses
"Собрать". Progress lives in the chat thread, and the user can leave the screen while
it runs.

Two steps in that sequence do not exist anywhere in the product today: the clarifying
round-trip and the plan. They are the substance of the redesign. Everything else is a
new surface over behaviour that already works.

## Decisions already taken

Do not reopen these without the user saying so.

| Question           | Decision                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| The Home tab       | Removed. The chat is the first tab and opens directly. There is no "Recent" screen in the new navigation.               |
| iOS widgets        | After the redesign, not during. Separate native target, comparable in size to the rest of the work.                     |
| What goes to Swift | Only what the system draws: WidgetKit, and the Liquid Glass material on the tab bar. Product logic stays in TypeScript. |
| Toolchain          | Xcode 26.2 on macOS Sequoia 15.8.3. The move to Expo SDK 56+ is a separate, later step.                                 |

## What the backend already supports

The generation service covers more of the new flow than it looks.

- **The six build stages in the design are the contract's stages,** one for one:
  `planning`, `retrieving_sources`, `parsing_sources`, `generating_cards`,
  `fetching_media`, `finalizing`.
- Progress, cancellation, idempotency keys and single-note regeneration all exist.
- All four sources behind the "+" button work: document, recording, article URL,
  YouTube URL.
- Every parameter on the plan card is already a field of `POST /generations`: card
  count, note types, language, difficulty.
- `capabilities` in `GET /health` (DEC-102) lets the plan offer only what the
  deployment can actually generate.

## What the backend does not support

Four gaps, in descending order of cost.

**Partial results.** The design shows "Уже готовы 6 из 30 — можно смотреть" with three
finished cards rendered in the chat. `GenerationJob` carries no intermediate cards; the
result arrives only when the job reaches `succeeded`. This is the most invasive change
to the contract. If a plain count is enough, it costs nothing instead.

**The clarifying round-trip.** No conversational endpoint, no session state, no
"question with options" shape. Open question below: whether the questions come from the
server or from client-side templates.

**The deck plan.** The design shows a topic breakdown with weights and a sample card
_before_ generation starts. Nothing returns that today — a job runs from request to
result without stopping.

**Notifications.** "Пришлю уведомление, когда колода будет готова." No push
infrastructure on either side.

Chat history is listed separately because it may not be a backend concern at all: if
threads live in local SQLite, it is frontend-only work.

## Code inventory

Measured at 8444 lines outside tests.

### Removed

| Slice                 | Lines | Why                                                      |
| --------------------- | ----- | -------------------------------------------------------- |
| `screens/create-deck` | 900   | The wizard is replaced by the chat                       |
| `screens/generation`  | 742   | The build moves into the chat thread                     |
| `screens/home`        | 68    | The design has no home screen; the chat is the first tab |

Roughly a fifth of the app. Only the screens go — `features/generate-deck` holds the
deck import and media download and stays.

### Untouched

`packages/srs`, `shared/db`, the model files under `entities/*`, `shared/api` with both
transports and the mock, `features/generate-deck`. None of it knows how the app looks.

### Rebuilt — same behaviour, new surface

`screens/decks`, `screens/deck-detail`, `screens/settings`, `screens/study`,
`screens/note-editor`, `screens/profile` (becomes "Прогресс"), and
`app/ui/tabs-layout.tsx` for the new tabs.

`widgets/occlusion` keeps its logic; only the mask colours need to move to the new
palette.

### The design system, component by component

Nothing in `shared/ui` is deleted. Every one of the twelve keeps its role; the
question per component is restyle or rewrite. Counts are consuming files outside
`shared/ui`, tests excluded. Two more were added for the floating tab bar.

| Component          | Used by | Verdict                                                                             |
| ------------------ | ------: | ----------------------------------------------------------------------------------- |
| `Text`             |      30 | **Done.** Added a `subtitle` variant (16/22 semibold); existing variants untouched  |
| `Screen`           |      16 | **Done.** `underTabBar` clears the floating bar and draws the bottom gradient fade  |
| `Button`           |      16 | **Done.** Already a 48px pill; added the `neutral` variant the design uses          |
| `Card`             |      10 | **Done.** Radius 20, 1px border, no shadow — the design gives in-app cards a border |
| `EmptyState`       |       8 | Verified against the design, no change needed                                       |
| `BackHeader`       |       5 | **Done.** Round glass button, optional centred title, reserved slot on the right    |
| `TextField`        |       4 | Verified against the design, no change needed                                       |
| `SegmentedControl` |       2 | Verified against the design, no change needed                                       |
| `PressableScale`   |       2 | Verified against the design, no change needed                                       |
| `IconButton`       |       1 | **Done.** 44px round; new `surface` prop — `plain`, `neutral`, `glass`              |
| `OptionList`       |       1 | Verified against the design, no change needed                                       |
| `Icon`             |       0 | Verified against the design, no change needed                                       |

### A size trap worth knowing

NativeWind resolves `rem` against React Native's default font size, 14, not the browser's 16.
Every Tailwind spacing class in this app is therefore 0.875× its documented pixel value:
`h-11` is 38.5pt, not 44. That is harmless while a layout is described entirely in classes,
and it bites the moment a class meets a number. `IconButton` set its glass circle to a literal
`44` and its pressable to `h-11`, so the button sat 5.5pt smaller in the top-left corner of its
own circle and every icon in the app looked 2.75pt up and to the left. The pressable is now
sized from the same constant as the circle. When a component mixes classes and literal sizes,
make both sides read from one constant.

| `GlassSurface` | 1 | **New.** Wrapper over the native module; `UIGlassEffect` on iOS 26, blur below. The effect is an absolutely-positioned backdrop, never the parent of its children: Fabric indexes a view's children by position, so an extra native subview made every unmount assert and crash |
| `TabIcon` | 1 | **New.** The design's stroke icons as SVG paths |

What is deleted lives inside the two doomed screens, not in the design system:
`create-deck-screen`, `source-field`, `image-toggle`, `note-type-picker`,
`generation-progress`, `generation-preview`, `generated-note-card`.

### New

The chat screen, the chat history drawer, and the progress screen's weekly chart. New
components with nothing to inherit from: the composer (glass pill with attach and
dictate), the floating tab bar (**done**), message bubbles, the plan card with its stacked-card
effect, the build card with stages and a finished-cards strip, the question card with
option chips, a history row, and the weekly bar chart.

### Chat, stage one (done)

Built on what the backend already answers, which is less than the mockups show. The
screen lives at `/chat` and is not yet the `create` tab, because the wizard is still the
only way to generate from a document, a recording or an article link.

Two tables carry it, both with `uuid` keys and `updatedAt`, as the sync decision requires:
`chat_threads` (title, status, the draft generation settings as JSON, `jobId`, a
`deckId` that nulls out when the deck is deleted) and `chat_messages` (a JSON body that
is a discriminated union: the user's text, an assistant notice, an attachment, the plan
card, the build card). Migration `0002`.

A thread moves through `draft → awaiting_confirmation → building →
awaiting_review → ready`, with `stopped` and `failed` as the other exits. Every
transition is a conditional `UPDATE` that names the statuses it may run from, so a race
between "stop" and a job finishing cannot land the thread in a false state.

Review still happens before anything is saved, as the product rule demands: a finished
job hands off to the existing `/generation/[jobId]` preview, and the thread is matched
back to the deck through `decks.generationJobId`. That reconciliation runs when the chat
is on screen, so a thread whose deck was imported elsewhere corrects itself on the next
visit rather than instantly.

Deliberately absent, because nothing backs them: the clarifying dialogue, the AI's own
plan with a topic breakdown and a sample card, and the strip of finished cards during the
build. The plan card shows what the user controls — card count, types, language — and the
note types are read-only until a picker lives somewhere both screens can reach.

Shared code moved down a layer to make this possible: `GENERATION_SOURCE`,
`CARD_COUNT_OPTIONS`, `GENERATABLE_TYPES` and `NOTE_TYPE_LABEL_KEY` now live in
`shared/config` and are re-exported from `wizard-options` for the wizard's remaining life.

### Progress (done)

The profile tab became "Прогресс". It was a stub with two hardcoded zeros; it now reads the
`reviews` table, which has been written from day one and is indexed on `reviewed_at`. No schema
change, no migration, no backend.

One query covers the screen: the last 365 days of `reviewedAt`, `rating` and `durationMs`,
capped at 5000 rows. Everything else — the seven-day buckets, the streak, the percentages — is
derived by `buildProgressStats`, a pure function with an injected `now` and fourteen tests.
Capping the rows bounds the work; a streak longer than the most recent 5000 reviews would be
undercounted, which no real history reaches.

Day boundaries come from the scheduler's own `getDayStart`, so a card answered at 01:00 lands on
the same day in the chart as in the review queue. The week is a rolling seven days ending today,
not Monday-to-Sunday, so the last column is always today, as the design shows. Walking back a day
at a time through `getDayStart` rather than subtracting 24 hours keeps the buckets correct across
a DST change.

Two definitions the design does not pin down: the streak counts consecutive days with at least one
review and a day that has not started yet does not break it; "с первого раза" is the share of
today's answers not rated «Снова», which is as close as the data gets to a first attempt. The
grade labels are reused from the `study` namespace rather than duplicated, so one rating is never
called two things.

`progress-stats.ts` imports `getDayStart` from `@/shared/lib/date/day-cutoff` and not from the
`shared/lib` barrel. The barrel pulls MMKV, which pulls React Native, which no Node test runner
can load. The `boundaries/entry-point` rule allows any entry point inside `shared`, and the narrow
import is what makes the logic testable.

The design needed no new colours: `--color-rating-again/hard/good/easy` already existed in both
themes with exactly the mockup's values.

### Settings (done)

The screen was three segmented controls stacked on a page. The design groups them the way iOS
does: a titled section, a card with divided rows, a footnote under it.

Two rows are new and they are not decoration. `dailyNewLimit` and `dailyReviewLimit` were
constants in `STUDY_DEFAULTS` that no user could reach; they now live in the settings store,
persist with the rest, and `study-screen` reads them instead of the constants. A stepper that
changed nothing would have been worse than no stepper.

Stepping is a pure function with bounds: new cards move by 5 up to 100, reviews by 25 up to 500,
both floored at zero. A value that sits off the grid snaps to the nearer grid point rather than
drifting, and a stored value that is negative or not a number is pulled back into range — the
store is persisted, so a bad value can outlive the bug that wrote it. Ten tests cover it.

Theme and the two languages became disclosure rows that open a bottom sheet, chosen over separate
screens: the sheet needs no route and no back trip for three options. It reuses the drawer's
motion — the modal does not fade, a dim layer fades on its own, and the panel springs in — so the
app has one way of presenting a surface over another, not two. `MOTION.DRAWER_DIM_MS` became
`MOTION.OVERLAY_DIM_MS` now that it serves both.

`OptionList` and `BackHeader` needed no change; `setting-card.tsx` is gone.

One thing worth knowing for the next dictionary change: i18next reads the locale JSON once at
init, so adding a key and relying on fast refresh shows the raw key id on screen. The app has to
be relaunched. The key is not missing and the dictionary is not broken.

### Decks (done)

The card itself already matched the design — tile, title, subtitle, due badge or the green check.
What the design added was a search affordance in the header and, on every deck built from a
chat, a second tap target that jumps back to the conversation that made it.

The chat button is the part with real plumbing behind it. `chat_threads.deckId` already exists and
`useChatThreadList` already selects it, so the link is a lookup, not a schema change: the screen
builds a deck → thread map, newest thread winning when more than one points at the same deck. The
map is a pure function with its own tests, because "newest wins" is a rule and rules drift.

Opening that thread needed a way to choose a thread from outside the chat screen, which until now
held its selection in local state. The thread id travels as a route param, the chat screen seeds
its selection from it, and then clears it. Clearing matters: without it, the param stays in the
URL, so a second tap on the same deck's chat button would not re-select the thread after the user
had started a new chat in between — the param would not have changed, so nothing would fire. It
also stops the tab from snapping back to an old thread the next time it is opened.

A thread id that does not exist, which is what a hand-made deep link can carry, lands on the empty
new-chat state and stays there. Sending a topic from it creates a fresh thread rather than writing
messages against the missing id, because the send branch keys off the loaded thread, not off the
id. That guard was already in place; it is worth knowing it is load-bearing now that the id can
come from outside the app.

Search filters titles client-side over the already-loaded list — no query change, no index. The
pill field was the one in the history drawer; it is now `shared/ui/SearchField` and both screens
use it, rather than a second copy living here.

One trap this uncovered: `PressableScale` puts `className` on its inner animated layer and
`containerClassName` on the outer `Pressable`. Splitting the row so the chat button sits outside
the deck's tap area meant the tap area needed `flex-1` on the **outer** layer. Sent to the inner
one it silently collapses the title column to zero width — the card still renders, just with no
text. Worth remembering for any other row that grows a second control.

The design also shows a deck that is still being generated sitting in the list, with an orange
tile and a progress subtitle. That row is **not** built. A deck does not exist until the user
reviews the generated cards and imports them, so such a row would have to come from the chat
threads rather than from `decks`, which makes the decks list a view over two tables. That is a
product decision, not a port, and the chat tab already shows a build in flight.

### Attach sheet (done)

The composer's `+` used to jump to the old wizard screen. It now opens a sheet with the three
sources the design lists: a document, an article link, a lecture recording.

Most of what this needed already existed and was simply not reachable from the chat. The thread
draft already carried `sourceKind` and `documentId`; `toGenerationRequest` already preferred a
document over a topic; `chat_messages` already had an `attachment` body with its own bubble. What
was missing was the path from a picked file to a thread.

Three things moved out of `screens/create-deck/model` so the chat could reach them without a
screen importing another screen: `useDocumentPick`, `useSourceDocument` and the `SubmitRoute`
type now live in `features/generate-deck`, and the two URL predicates in `shared/lib/url`. The
move changed no logic — it is the relocation the redesign always implied. `useDocumentPick` also
grew a promise form, `pickDocument`, because the chat needs the picked file in a flow rather than
in state; the hook now wraps that function, so the wizard is unaffected.

The composer honours its own placeholder now. "Topic or link" used to send a link as a topic; a
link typed into a **new** chat is classified and routed down the article or the recording branch,
a YouTube link going to the recording one. Inside an existing thread the text stays a message —
there the placeholder is "Anything to change?", and a long reply must not be mistaken for a source.

Two smaller decisions worth recording. The sheet stays open while a source is being prepared, so
progress and failure have one place to appear rather than a toast; the error is the same
code-to-message mapping the wizard uses, so a refused file type reads the same in both. And a send
the app refuses no longer clears the composer — `onSend` returns whether it accepted the text, and
the box keeps it if it did not.

**A NativeWind trap, the second of its kind.** A colour passed through `className` does not
reliably beat the colour baked into `Text`'s variant class. `text-danger` on a `variant="label"`
rendered black, not red, even though `danger` sits later in the Tailwind config than `foreground`.
`!text-danger` fixes it. Worth knowing that the same bug is sitting in `shared/ui/TextField`, whose
error line and the wizard's both use the plain form.

With this the old wizard route is unreferenced: nothing in the app navigates to `/wizard` any more.
Deleting `screens/create-deck`, `screens/generation`, `app/wizard.tsx` and `ROUTE.WIZARD`, and
dropping the tab bar to three tabs, is now a clean removal rather than a refactor.

### Tab bar badge (done)

The design marks a running build with one orange dot on the Главная tab, and nowhere else —
the Decks mockup has no "собирается" row, so the decks list stays a view over one table. The
dot now sits on the chat tab, driven by a live query for threads in `building`.

It needed no new state: the thread status already moves to `building` on confirmation and
away from it when the job settles, so the badge follows the same transitions the chat screen
uses, and appears and clears without a relaunch.

One deviation. The mockup rings the dot in the bar's own background colour so it reads as cut
out of the icon. Our bar is a glass surface with no solid colour to match, so the ring is
dropped rather than faked with an approximation that would halo against whatever is scrolling
underneath.

### Three tabs (done)

The design's tab bar carries three tabs — Главная, Колоды, Прогресс — and the first one, behind
a house icon, is the chat. There is no separate home screen anywhere in the mockups.

So the chat took the `index` route and the house icon, and `screens/home` is gone. The aggregate
"33 cards due" card went with it and has no replacement: in the design the per-deck counts live
in the deck rows and the total lives in the home-screen widget. `SCREEN.CREATE` is gone too —
the chat is `SCREEN.HOME` now, which is also where the building badge hangs.

The third tab said "Профиль" while the screen inside it already said "Прогресс". It says
Прогресс now, as the design does.

**The chat's address changed from `/create` to `/`.** Nothing in the app hard-codes the old one —
the decks screen builds its link through `routes.createWithThread`, which now yields
`/?threadId=…` — but an external link to `deckly://create` no longer resolves.

Two hooks, `useRecentDeckSummaries` and `useDueCardCount`, lost their only caller with the home
screen. They are left in place: the widgets work will want the due count, and deleting entity API
in a navigation change is the wrong place for it.

### The last two gaps the backend was not blocking (done)

A line-by-line pass over all fourteen mockups left exactly two items that needed no new contract.

**The history row now carries the build percent.** The design reads "Собирается, 72%"; the row
said only "Собирается". It subscribes to the same job query the chat screen polls, so React Query
serves both from one cache rather than doubling the polling. The percent is gated on the thread
still being `building`, not merely on the query having data: a finished job leaves its result in
the cache, and without that guard a stopped or failed thread would have read "Собирается, 100%".

**The plan card's subtitle gained the difficulty.** It showed the language alone against the
design's "С нуля, русский → испанский". Difficulty was already in the draft, so the first half was
free; the "русский → испанский" direction is not expressible — the draft carries one language, not
a pair, and inventing a second field for a subtitle would be the wrong trade.

`DIFFICULTY_LABEL_KEY` moved from `wizard-options` to `shared/config` and is re-exported there for
the wizard's remaining life, the same path `NOTE_TYPE_LABEL_KEY` took. Percent rounding moved to
`toProgressPercent` in `entities/generation`, so the build card and the history row cannot drift
apart on it.

After this, everything still missing from the design is blocked on something outside the frontend:
partial cards, the clarifying round-trip, the plan's topic breakdown and sample card, the time
estimate and the source count all need contract changes, and the widgets need a native extension.

## What actually makes the app feel native

Worth stating plainly, because the intuitive answer is wrong.

**Navigation is already native.** `Stack` from expo-router goes through
`react-native-screens` to a real `UINavigationController`. Screen transitions, the
interactive back-swipe and scroll physics are system behaviour today, not an imitation.

**The real tells are these, in order of payoff:**

1. **There is barely any motion at all.** Nineteen animation calls in the whole app,
   twelve of them in the splash. Only three things animate: a press, the segmented
   control's thumb, and the card flip. Real motion design arrives with the redesign —
   cards entering the chat, the plan stack, build progress.
2. **Curves were duration-based, not spring-based.** Fixed-duration easing reads as
   foreign on iOS even to someone who cannot name why. Addressed for press and the
   segmented control (see "Motion foundation" below); deliberately left alone for the
   card flip, where a spring overshoot looks wrong.
3. **Haptics are nearly absent.** `expo-haptics` is installed and was called in exactly
   one place — rating a card in study. Selection feedback is now on the segmented
   control. The policy below says where it goes next.
4. **The tab bar is drawn in JS, and the design does not want a system one.** Verified
   on an iOS 26.3 simulator with the app built against the iOS 26.2 SDK: the tab bar
   looks exactly as it does on iOS 18. The system cannot apply Liquid Glass to a view
   the app draws itself, and upgrading the toolchain changes nothing here on its own.

   The design's bar is not a `UITabBar` either — it is a floating pill, inset 44pt from
   each side, 64pt tall, 32pt radius, with a badge dot on Главная while a deck builds.
   So the answer is not "hand the tab bar to the system": it is a **system material on
   our own shape**, a `UIVisualEffectView` with `UIGlassEffect`. That is the one place
   where a small Swift view earns its keep — a single shape, no data, so the bridge
   costs nothing.

### Motion foundation (done)

`shared/config/motion.ts` holds the presets so the rebuilt screens inherit them instead
of each inventing its own timing:

| Preset          | Used by                                                           |
| --------------- | ----------------------------------------------------------------- |
| `PRESS_IN_MS`   | the press-down on every `Button` and `Card`, via `PressableScale` |
| `PRESS_RELEASE` | the spring back on release                                        |
| `SLIDE`         | the segmented control's thumb                                     |

Add a preset here rather than a duration at the call site. Not everything wants a
spring: a flip, a fade and a one-shot choreography are better as timing.

### Haptics policy

Feedback marks a decision the user made, not every touch. Do not put haptics in
`PressableScale` — every button in the app would buzz.

| Event                                                                 | Call                                        |
| --------------------------------------------------------------------- | ------------------------------------------- |
| Changing a selection (segmented control, tab)                         | `Haptics.selectionAsync()`                  |
| Rating a card                                                         | impact, Heavy for Again and Light otherwise |
| Committing a primary action (send, confirm the plan, start the build) | impact Medium                               |

The third row has nowhere to live until the chat exists; it is the rule the new screens
should follow.

Reanimated runs on the UI thread, so frame rate is not the problem and moving animation
to SwiftUI buys nothing. Rewriting screens in Swift costs more than it returns for a
second reason: the data lives in JS — decks are read from SQLite through Drizzle — so
every native screen pays a bridge for content it cannot reach on its own.

## Toolchain

Two separate steps, often confused for one:

| Goal                                | Xcode     | macOS         | State             |
| ----------------------------------- | --------- | ------------- | ----------------- |
| Native Liquid Glass (iOS 26 SDK)    | 26.0–26.3 | Sequoia 15.6+ | **done**          |
| Expo SDK 56+ (lifts the SDK 54 pin) | 26.4+     | Tahoe 26.2+   | blocked on the OS |

The machine runs Sequoia 15.8.3 with **Xcode 26.3**, the last release of the 26 line
that installs on Sequoia. SDK 54 was rebuilt under it from an empty DerivedData with no
errors and no source changes. Xcode 16.2 is kept alongside as a fallback.

Do not install Xcode from the App Store: it offers the latest release, which requires
Tahoe and will not run here. `xcodereleases.com` indexes Apple's own download links for
older versions.

Custom native code cannot live in the generated `ios/` directory — `expo prebuild`
overwrites it. It belongs in a local Expo module or a config plugin.

## Open tickets that intersect this work

- [DEC-106](https://chupikx228.atlassian.net/browse/DEC-106) — profile statistics are
  hardcoded zeros. The new Progress screen is exactly this ticket with a design.
- [DEC-109](https://chupikx228.atlassian.net/browse/DEC-109) — scheduling settings have
  strings but no controls; the redesigned Settings screen is where they land.
- [DEC-107](https://chupikx228.atlassian.net/browse/DEC-107) — no error boundary. Worth
  doing before a large rewrite, not after.
- [DEC-108](https://chupikx228.atlassian.net/browse/DEC-108),
  [DEC-110](https://chupikx228.atlassian.net/browse/DEC-110),
  [DEC-111](https://chupikx228.atlassian.net/browse/DEC-111) — unreachable features and
  dead constants. Decide per item rather than carrying them into the new UI.
- [DEC-112](https://chupikx228.atlassian.net/browse/DEC-112) — the occlusion region
  schema is looser than the contract.

## What the design implies and the data model does not have

Three things the boards take for granted that nothing in the app supports yet.

**Dictation in the composer.** The composer has a dictate button next to the text
field. The backend accepts a recording upload, but speech on the device is a separate
decision: transcribe locally and send text, or send audio down the recording path.

**A deck knows its chat.** The deck list links back to the conversation that produced
the deck, and shows a deck that is still building. Neither the link nor that state
exists in the `decks` table.

**Search over decks.** The deck screen has a search field. This answers an open
question in DEC-108, where `deck.list.searchPlaceholder` sits unused and the ticket asks
whether search is wanted at this library size. The design says yes.

## Open questions

**Where does the dialogue live?** Server-side means a conversational endpoint and
session state. Client-side templates per request type mean no backend work at all, and
dumber questions.

**What is the plan, mechanically?** Either a separate cheap "plan but do not build"
call, or a first stage of the existing job that stops and waits for confirmation. The
second is cheaper infrastructurally but breaks the current job model, which runs to
completion on its own.

**Are partial cards actually needed?** The most expensive item in the contract. If
"готово 6 из 30" without showing the cards is acceptable, only a number changes.
