# Code style

Normative. Match this exactly; do not introduce personal variations.

## Language

- TypeScript only, `strict: true`. There are no `.js` or `.jsx` files in this repository.
- `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noImplicitOverride` are on.
  Handle the resulting `undefined` cases, do not silence them.
- **No comments.** If a block needs explanation, the names are wrong or it belongs in a
  markdown doc.

## Typing

- `any` is banned. Use `unknown` at boundaries and narrow with Zod.
- Non-null assertions (`!`) are banned. Narrow explicitly or return early.
- `as` is banned except immediately after a Zod parse, and in `as const`.
- `interface` for object shapes that are extended or implemented, including component props.
  `type` for unions, intersections, mapped and utility types.
- Prefer union literals over enums. Derive the type from the constant object:

  ```ts
  export const NOTE_TYPE = {
    BASIC: 'basic',
    CLOZE: 'cloze',
  } as const;

  export type NoteType = (typeof NOTE_TYPE)[keyof typeof NOTE_TYPE];
  ```

- Every exported function has an explicit return type. Local functions may infer.
- Model impossible states out of existence with discriminated unions instead of optional
  fields that must be checked together.

## Validation

Every value entering the app from outside is parsed with Zod before use. That means HTTP
responses, SQLite rows, MMKV values, deep link params and route params. The Zod schema is
the single definition; the TypeScript type is inferred from it with `z.infer`, never written
twice.

## Files and naming

| Thing                | Convention                                 | Example                             |
| -------------------- | ------------------------------------------ | ----------------------------------- |
| Files and folders    | `kebab-case`                               | `deck-card.tsx`, `use-due-cards.ts` |
| Components           | `PascalCase`                               | `DeckCard`                          |
| Hooks                | `useCamelCase`                             | `useDueCards`                       |
| Stores               | `useXStore`                                | `useStudySessionStore`              |
| Constant objects     | `SCREAMING_SNAKE_CASE`                     | `QUERY_KEY`, `ROUTE`                |
| Types and interfaces | `PascalCase`, no `I` prefix                | `Deck`, `DeckCardProps`             |
| Zod schemas          | `xSchema`                                  | `deckSchema`                        |
| Booleans             | `is` / `has` / `can` prefix                | `isDue`, `hasMedia`                 |
| Event handlers       | `handleX` in the component, `onX` in props | `onPress`, `handlePress`            |

One component per file, and the file is named after it.

## Exports

- Named exports everywhere.
- Default exports appear **only** in `frontend/apps/mobile/app/**` route files, because expo-router
  requires them.

## Components

```tsx
interface DeckCardProps {
  deck: Deck;
  onPress: (deckId: string) => void;
}

export const DeckCard = ({ deck, onPress }: DeckCardProps) => {
  const { t } = useTranslation('deck');

  const handlePress = useCallback(() => {
    onPress(deck.id);
  }, [deck.id, onPress]);

  return (
    <Pressable className="rounded-3xl bg-surface p-4" onPress={handlePress}>
      <Text className="text-lg font-semibold text-foreground">{deck.title}</Text>
      <Text className="text-sm text-muted">{t('card.dueCount', { count: deck.dueCount })}</Text>
    </Pressable>
  );
};
```

Rules:

- Arrow function assigned to a `const`, props destructured in the signature.
- Props interface named `<Component>Props`, declared directly above the component.
- No inline object or array literals in JSX props — they allocate on every render.
- No anonymous functions passed to a child that is memoised.
- Early return for loading and empty states rather than nested ternaries in JSX.
- Order inside a component: hooks, derived values, callbacks, effects, early returns, JSX.

## One component per file, and never nested

This is about extracted components, not markup. Inline JSX inside a `return` is fine — you are
not required to shred a layout into sub-components. The rule fires the moment you pull a piece
out as a `<Child />`: it moves to its own file under `ui/`, named after it, and is imported. A
second component declared in the same file is not allowed.

Never declare a component or a hook inside another component's body. It is recreated on every
render, loses its identity, and the rules of hooks and `no-nested-components` reject it.
Components and hooks live at module top level or in their own file. A parent composes its
children — it holds the structure and passes data and callbacks down as props; the children
are presentational, one file each. Only the slice's public entry point is exported from
`index.ts`; private sub-components are imported by relative path inside the slice.

## When a component is doing too much

Split it — logic into a hook in the slice's `model/`, UI pieces into their own files under
`ui/` — as soon as any one of these is true:

- its JSX runs past roughly 100 lines and you scroll to follow the structure;
- more than four or five `useState` sit together — it is juggling several independent concerns;
- more than two `useEffect` watch different things (a subscription, an animation, an outside
  tap);
- two levels of abstraction share the file — a screen skeleton next to a single control's
  markup;
- business logic and presentation are mixed — the component knows a query key, a validation
  rule and a border colour at once;
- you catch yourself copy-pasting markup or a `handleX` into another file — it belongs in
  `shared`;
- verifying one interaction in a test needs three mocks and a provider;
- a prop is drilled through three levels for one line at the bottom.

Extracting slice logic into a `model/` hook is the default once it starts to crowd the markup,
but it is not a hook per component: if a component only calls a ready query hook and renders,
a `model/` hook is indirection for its own sake. Extract when there is enough logic — state
plus several handlers plus mutations — that it gets in the way of reading the JSX.

## Styling

- NativeWind classNames only. `StyleSheet.create` and inline `style` objects are used only
  where NativeWind cannot express it, such as an animated style driven by Reanimated.
- All colours, spacing, radii and font sizes come from `tailwind.config.ts` tokens. Never a
  raw hex value or a raw pixel number in a component.
- Dark mode is supported by every component from the moment it is written, via `dark:`.
  There is no retrofit pass.
- Spacing follows an 8pt grid. Radii are `rounded-2xl` (16), `rounded-3xl` (24) or
  `rounded-[32px]` for sheets.
- **A text colour passed to `Text` does not always beat the variant's own colour.** Every
  `Text` variant already carries `text-foreground` or `text-muted`, and NativeWind resolves
  the clash by the order it emits the utilities, which is alphabetical by colour name — not by
  the order of the classes you wrote. So `text-primary`, `text-success` and `text-warning` win,
  and `text-danger` silently loses and renders as ordinary body text. Write `!text-danger`.
  The same applies to any colour whose name sorts before `foreground`, or before `muted` on the
  `overline` and `caption` variants. Icons are unaffected: they take only the class you give them.
- NativeWind's rem is 14, not 16, so every spacing class is 0.875x its documented pixel value
  (`h-11` is 38.5pt). Harmless while a layout is all classes; it breaks as soon as a class has
  to line up with a literal number.
- **A single-line `TextInput` takes `text-input`, never `text-body`.** iOS applies the paragraph
  style to the placeholder as well as the value, and sinks both by roughly half the extra
  leading, so `text-body`'s 24px line height drops the text 2.3pt below the centre of its row
  and away from the icons beside it. `text-input` is the same 16px with no line height at all.
  The slope is 1.5 screen pixels per point of `lineHeight` at 3x, if a measurement is ever
  needed again.

### Scroll edges

A scrolling region never ends in a hard cut, and a header never sits on an opaque slab above it.
`Screen` renders its `header` as a floating layer over the content, with a band of real blur
underneath it, so rows pass behind the title instead of stopping at it.

`Screen` measures the header and sizes the band itself: full blur down to the header's bottom
edge, then a fade over `GLASS_FADE_TAIL`. Scrollable content gets the matching top padding for
free. A screen that brings its own `FlashList` or `ScrollView` passes `bleedTop` and takes the
inset from the render prop, `{(topInset) => ...}`, applying it as the list's
`contentContainerStyle.paddingTop`. Anything in that branch that fills the screen — an empty
state — still needs `flex-1`, or the padding wrapper collapses it to nothing.

Whatever belongs above the list goes in `header`: the back button, the title, a search field,
a row of actions. Leaving it in the children puts it under the band.

The band is the native glass view masked by a `CAGradientLayer`, not a colour wash. Two details
make it read as part of the screen rather than a plate laid on top:

- **It does not exist until something scrolls under it.** The native view walks up its ancestors
  for the nearest `UIScrollView`, observes `contentOffset`, and scales the mask's alpha by how
  far the content has travelled. At rest the mask is fully transparent, so there is no tinted
  rectangle over an untouched screen. The search has to climb the ancestor chain, not just read
  the immediate siblings: the view's own parent is its wrapper, which holds nothing else.
- **The fully-opaque stretch is long and the ramp is short.** A gentle ramp across the whole band
  reads as a wash, because at half alpha half-blurred glass lies over sharp text and the text
  stays legible. A line of text has to sit entirely inside the solid part to look blurred at all.

It defaults to the `material` style — `UIBlurEffect(.systemThinMaterial)` — because Liquid Glass
draws specular highlights tuned to a closed shape, and a wide fading strip is not one.

### Glass surfaces

`GlassSurface` is the raw native wrapper. `FrostedSurface` is the one most screens want: the
same `UIGlassEffect` plus the design's tint (`GLASS_TINT`, keyed on the colour scheme) and its
drop shadow (`GLASS_SHADOW`, `0 8px 24px rgba(20,22,45,0.12)` from the mockups). Plain glass is
genuinely see-through — it refracts the backdrop rather than hiding it — so over white cards it
reads as nothing at all. The tint is what makes it a surface; the shadow is what separates it
from content that is already white. `IconButton` and `SearchField` expose this as
`surface="frosted"`, against `surface="glass"` for the untinted version used over the page
background.

The tint is a real `UIGlassEffect.tintColor` passed down to the native view, not a translucent
`View` laid over the glass. An overlay works visually but clips to the view's bounds instead of
living inside the lens.

**Never unmount a glass surface.** This is a defect in iOS 26, not in this code: a
`UIVisualEffectView` carrying a `UIGlassEffect` that is destroyed and recreated in the same
place comes back blank. Logging from the native view shows the second instance with identical
`bounds`, `window`, `tintColor` and corner radius — and nothing drawn. Re-applying the effect
when the view enters a window, after its first non-zero layout, or on the next runloop turn all
fail to bring it back. `UIBlurEffect` survives the same cycle, so the bug is specific to Liquid
Glass.

The consequence is a rule about JSX, not about Swift: anything wrapping a `GlassSurface` must
stay mounted for the life of its screen. Hide it with opacity, a transform, or both, and set
`pointerEvents` to match — the way `GlassTabBar`, `DeckSearchDock`, `DecksHeader` and
`ChatHeader` all do. A conditional `{isOpen ? <Thing/> : null}` around glass looks right the
first time and is blank on every open after that, which is why it is easy to ship.

## Lists

- `FlashList` for any list that can exceed roughly 20 items. `.map()` only for small static
  collections.
- `keyExtractor` returns a stable domain id, never the index.
- `renderItem` is a hoisted, memoised component, not an inline closure.

## Performance

- Wrap list item components and anything below a frequently updating parent in `memo`.
- `useCallback` for any function passed to a memoised child or into a dependency array.
  Do not wrap functions that are only called locally.
- `useMemo` only for genuinely expensive work or referential stability, not for arithmetic.
- Subscribe to Zustand with a narrow selector. Reading the whole store re-renders on every
  change. See `state-management.md`.
- Animations run on the UI thread via Reanimated worklets. Do not animate with `setState`.

## Async and errors

- `async/await`, never raw `.then()` chains.
- Never swallow an error. Either surface it to the user through a translated message or
  rethrow it so a boundary handles it.
- Errors thrown by the API layer are typed application errors, not raw fetch failures. The
  HTTP client maps status codes to them.
- No `useEffect` for data fetching. That is TanStack Query's job.
- `useEffect` is a last resort in general. Prefer deriving during render, event handlers, or
  a store subscription.

## Testing

- Pure logic in `frontend/packages/srs` is fully unit tested with Vitest. It has no React Native
  dependency and runs in milliseconds.
- Zod schemas covering API responses have a test with a realistic fixture.
- Components are tested with React Native Testing Library only when they contain branching
  logic worth protecting. Snapshot tests are not used.

## Before you finish

1. Types pass with no new errors.
2. No `any`, `!`, unexplained `as`, or comments were introduced.
3. No user-facing string literal was introduced outside a locale file.
4. No new magic string that should have gone into `shared/config`.
5. No unrelated file was modified.
