import { describe, expect, it } from 'vitest';

import { NOTE_TYPE } from '@/shared/config';

import { availableNoteTypes, retainAvailable } from './note-type-availability';
import type { GeneratableType } from './wizard-options';

const capabilities = (noteTypes: string[]) => ({
  noteTypes,
  sourceKinds: ['topic'],
  maxDocumentBytes: 1,
  maxRecordingBytes: 1,
});

describe('availableNoteTypes', () => {
  it('hides image occlusion when the server reports no capabilities at all', () => {
    expect(availableNoteTypes(undefined)).not.toContain(NOTE_TYPE.IMAGE_OCCLUSION);
  });

  it('still offers the types that never depend on the deployment', () => {
    expect(availableNoteTypes(undefined)).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.BASIC_REVERSED,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('offers image occlusion once the server says it can generate it', () => {
    const available = availableNoteTypes(
      capabilities([
        NOTE_TYPE.BASIC,
        NOTE_TYPE.BASIC_REVERSED,
        NOTE_TYPE.CLOZE,
        NOTE_TYPE.IMAGE_OCCLUSION,
      ]),
    );

    expect(available).toContain(NOTE_TYPE.IMAGE_OCCLUSION);
  });

  it('hides image occlusion on a deployment without a vision key', () => {
    const available = availableNoteTypes(
      capabilities([NOTE_TYPE.BASIC, NOTE_TYPE.BASIC_REVERSED, NOTE_TYPE.CLOZE]),
    );

    expect(available).not.toContain(NOTE_TYPE.IMAGE_OCCLUSION);
  });

  it('drops a type the server no longer accepts', () => {
    expect(availableNoteTypes(capabilities([NOTE_TYPE.BASIC]))).toEqual([NOTE_TYPE.BASIC]);
  });

  it('ignores note types it does not know', () => {
    expect(availableNoteTypes(capabilities([NOTE_TYPE.BASIC, 'something_new']))).toEqual([
      NOTE_TYPE.BASIC,
    ]);
  });

  it('falls back to the unconditional types rather than leaving nothing to pick', () => {
    expect(availableNoteTypes(capabilities([]))).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.BASIC_REVERSED,
      NOTE_TYPE.CLOZE,
    ]);
  });

  it('falls back when the server offers only types this app cannot request', () => {
    expect(availableNoteTypes(capabilities(['multiple_choice']))).toEqual([
      NOTE_TYPE.BASIC,
      NOTE_TYPE.BASIC_REVERSED,
      NOTE_TYPE.CLOZE,
    ]);
  });
});

describe('retainAvailable', () => {
  const selected: readonly GeneratableType[] = [NOTE_TYPE.BASIC, NOTE_TYPE.IMAGE_OCCLUSION];

  it('drops a selected type that the server stopped offering', () => {
    expect(retainAvailable(selected, [NOTE_TYPE.BASIC])).toEqual([NOTE_TYPE.BASIC]);
  });

  it('keeps a selection the server still accepts', () => {
    expect(retainAvailable(selected, [NOTE_TYPE.BASIC, NOTE_TYPE.IMAGE_OCCLUSION])).toEqual(
      selected,
    );
  });

  it('can empty the selection, so the form can refuse to submit', () => {
    expect(retainAvailable([NOTE_TYPE.IMAGE_OCCLUSION], [NOTE_TYPE.BASIC])).toEqual([]);
  });
});
