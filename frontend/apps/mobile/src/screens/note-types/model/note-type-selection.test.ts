import { describe, expect, it } from 'vitest';

import { NOTE_TYPE } from '@/shared/config/note-types';

import { toOfferedTypes, toggleNoteType } from './note-type-selection';

describe('toOfferedTypes', () => {
  it('offers only the always-available types while health is still unknown', () => {
    expect(toOfferedTypes(undefined)).not.toContain(NOTE_TYPE.IMAGE_OCCLUSION);
  });

  it('offers occlusion once the server advertises it', () => {
    expect(toOfferedTypes(['basic', 'cloze', 'image_occlusion'])).toContain(
      NOTE_TYPE.IMAGE_OCCLUSION,
    );
  });

  it('hides occlusion when the server stops advertising it', () => {
    expect(toOfferedTypes(['basic', 'cloze'])).not.toContain(NOTE_TYPE.IMAGE_OCCLUSION);
  });

  it('keeps the always-available types even when the server lists none of them', () => {
    expect(toOfferedTypes([])).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.BASIC_REVERSED,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('ignores server types the app cannot generate', () => {
    expect(toOfferedTypes(['multiple_choice', 'basic_optional_reversed'])).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.BASIC_REVERSED,
      NOTE_TYPE.CLOZE,
    ]);
  });
});

describe('toggleNoteType', () => {
  it('adds a type that was not selected', () => {
    expect(toggleNoteType([NOTE_TYPE.BASIC], NOTE_TYPE.CLOZE)).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('removes a type that was selected', () => {
    expect(toggleNoteType([NOTE_TYPE.BASIC, NOTE_TYPE.CLOZE], NOTE_TYPE.CLOZE)).toEqual([
      NOTE_TYPE.BASIC,
    ]);
  });

  it('refuses to clear the last remaining type', () => {
    expect(toggleNoteType([NOTE_TYPE.CLOZE], NOTE_TYPE.CLOZE)).toEqual([NOTE_TYPE.CLOZE]);
  });

  it('keeps the canonical order however the types were added', () => {
    const selection = toggleNoteType(
      toggleNoteType([NOTE_TYPE.CLOZE], NOTE_TYPE.BASIC_REVERSED),
      NOTE_TYPE.BASIC,
    );

    expect(selection).toEqual([NOTE_TYPE.BASIC, NOTE_TYPE.BASIC_REVERSED, NOTE_TYPE.CLOZE]);
  });

  it('drops a duplicate that reached the draft from elsewhere', () => {
    expect(toggleNoteType([NOTE_TYPE.BASIC, NOTE_TYPE.BASIC], NOTE_TYPE.CLOZE)).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('drops a type the server cannot generate rather than carry it along', () => {
    expect(toggleNoteType([NOTE_TYPE.BASIC, NOTE_TYPE.MULTIPLE_CHOICE], NOTE_TYPE.CLOZE)).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('still refuses to empty a selection held by one unknown type', () => {
    expect(toggleNoteType([NOTE_TYPE.MULTIPLE_CHOICE], NOTE_TYPE.MULTIPLE_CHOICE)).toEqual([
      NOTE_TYPE.MULTIPLE_CHOICE,
    ]);
  });

  it('never returns an empty selection', () => {
    const types = [NOTE_TYPE.BASIC, NOTE_TYPE.BASIC_REVERSED, NOTE_TYPE.CLOZE];
    let selection: readonly NoteTypeValue[] = types;

    for (const type of types) {
      selection = toggleNoteType(selection, type);
    }

    expect(selection.length).toBeGreaterThan(0);
  });

  it('keeps occlusion once selected instead of dropping it', () => {
    expect(toggleNoteType([NOTE_TYPE.BASIC], NOTE_TYPE.IMAGE_OCCLUSION)).toContain(
      NOTE_TYPE.IMAGE_OCCLUSION,
    );
  });
});

type NoteTypeValue = (typeof NOTE_TYPE)[keyof typeof NOTE_TYPE];
