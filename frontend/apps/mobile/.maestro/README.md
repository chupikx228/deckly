# End-to-end flows

[Maestro](https://maestro.dev) drives the real app on a booted iOS simulator. These flows cover
the journeys that unit tests cannot: navigation, the generation state machine over time, and the
study session from first card to summary.

## Prerequisites

- `brew tap mobile-dev-inc/tap && brew install mobile-dev-inc/tap/maestro`
- A JDK 17 or newer. `run.sh` finds one itself when the default `java` is older.
- A booted simulator with the dev client installed (`pnpm ios` once).
- Metro running (`pnpm start`) — the dev client loads its bundle from it.

## Running

```bash
pnpm e2e                                         # every flow
./.maestro/run.sh .maestro/flows/smoke-tabs.yaml # one flow
```

Every flow carries tags, so a slice of the suite can be run on its own:

| Tag          | Covers                                                  |
| ------------ | ------------------------------------------------------- |
| `smoke`      | the journeys that must never break                      |
| `chat`       | the composer, attachments and the build state machine   |
| `generation` | the review-before-saving screen                         |
| `decks`      | the deck list, the hand-made deck and the card editor   |
| `settings`   | language, theme and the daily limits                    |
| `deeplink`   | routes opened from outside the app                      |
| `hostile`    | payloads a user or a server might send to break the app |
| `regression` | boundaries and corners that have broken before          |

```bash
./.maestro/run.sh .maestro/flows --include-tags hostile
```

## What the flows assume

Every flow starts from `clearState`, so each one runs against a first-launch app with an empty
database. Two consequences follow from that:

- **The app comes up in English.** The stored locale is part of the state that is cleared, so
  i18next falls back to the simulator's own language. The assertions use the `en` strings on
  purpose: they hold on any machine, with no simulator configuration.
- **The streak screen always shows.** Finishing a deck on a fresh install extends the streak to
  one day, so the celebration screen sits between the last card and the summary.

Selectors match the accessibility tree, and Maestro matches a selector against the **whole**
string, not a substring — `Check the settings` does not match `Check the settings. …`, but
`Check the settings.*` does. This bites constantly, because the app composes labels out of
several pieces:

| On screen            | In the tree                                                     |
| -------------------- | --------------------------------------------------------------- |
| a card-count segment | `10, 10`                                                        |
| a rating button      | `Good, 10m`                                                     |
| a disclosure row     | `Card type: Question and answer`, `Interface language: English` |
| an option in a sheet | `Fill in the blank, One card for every blank you mark`          |
| a saved card's row   | its question, a comma, then its answer and explanation          |
| the selected option  | the label with a trailing `, `                                  |

So a disclosure row is reached with `Card type: .*`, an option with `Fill in the blank, .*`, and
a payload inside a longer label with `.*<payload>.*`.

Two navigation facts the flows depend on. The tab bar belongs to the tab routes only: a stacked
route — deck detail, the card editor, settings, a study session — does not draw it, so a flow
that has just saved a deck must tap **Back** before it can tap **Decks**. And the review screen's
back control is labelled **Close**, not **Back**, because leaving it discards the generated
cards.

The backend is not involved. `shared/api` falls back to its in-memory mock unless
`EXPO_PUBLIC_API_MOCK=false`, so a build takes the mock's fixed ~8.4 s through six stages, and a
topic containing `fail` fails the job on purpose — which is what `chat-generation-failed` uses.

## Dismissing the keyboard

`hideKeyboard` is a tap on iOS, not a gesture, so it lands on whatever sits under that point.
In `build-deck` it runs **before** the message is sent, while the composer is the only thing in
the footer — once the plan card is on screen, the same call hits **Build** and starts the build
by accident. Sending with the keyboard still up is covered by `chat-attachment-staged`, which
taps **Send** without dismissing anything.

It fails outright on the card editor and the deck composer ("couldn't hide the keyboard"), so
those flows never call it. They do not need to: the footer lifts above the keyboard, so the
counter, **Save** and **Create deck** stay reachable. A field keeps focus after `inputText`,
which means `eraseText` can follow straight on without tapping the field again — and tapping it
again would fail anyway, since its label is the typed text once something has been typed.

## What belongs here and what does not

A flow earns its place when the behaviour only exists on a device: navigation, a state machine
over time, a gesture, a keyboard, text that must survive a restart. Pure rules are cheaper and
stricter one layer down, as Vitest:

- which strings count as an article or a recording link — `shared/lib/url/article-url.test.ts`
- which URLs may be fetched at all — `shared/lib/url/http-url.test.ts`
- what the composer does with a topic of 2, 3, 200 or 201 characters —
  `screens/chat/model/composer-route.test.ts`
- what the parser does with a note the model got wrong — `entities/note/model/hostile-note.test.ts`

Three things cannot be reached from here at all and need a layer this suite does not have: a
forged server response (an intercepting proxy, or a stub transport), a hand-edited database, and
anything the backend alone decides, such as refusing to fetch a private address.
