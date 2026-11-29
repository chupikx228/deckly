import { describe, expect, it } from 'vitest';

import { LICENSE_KIND, describeLicense } from './license';

describe('describeLicense', () => {
  it('reads a CC BY licence', () => {
    expect(describeLicense('CC-BY-4.0')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC BY 4.0',
    });
  });

  it('reads a CC BY-SA licence', () => {
    expect(describeLicense('CC-BY-SA-3.0')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC BY-SA 3.0',
    });
  });

  it('reads CC0 without turning it into CC BY', () => {
    expect(describeLicense('CC0-1.0')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC0 1.0',
    });
  });

  it('reads public domain as its own kind, carrying no label', () => {
    expect(describeLicense('Public-Domain')).toEqual({ kind: LICENSE_KIND.PUBLIC_DOMAIN });
  });

  it('accepts an identifier in any case', () => {
    expect(describeLicense('cc-by-sa-4.0')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC BY-SA 4.0',
    });
  });

  it('keeps the version exactly as given for a ported variant', () => {
    expect(describeLicense('CC-BY-SA-3.0-DE')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC BY-SA 3.0-DE',
    });
  });

  it('trims surrounding whitespace', () => {
    expect(describeLicense('  CC-BY-4.0  ')).toEqual({
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: 'CC BY 4.0',
    });
  });

  it('falls back to the raw identifier when it recognises nothing', () => {
    expect(describeLicense('MIT')).toEqual({
      kind: LICENSE_KIND.UNRECOGNISED,
      label: 'MIT',
    });
  });

  it('reports an empty identifier as unrecognised with an empty label', () => {
    expect(describeLicense('   ')).toEqual({ kind: LICENSE_KIND.UNRECOGNISED, label: '' });
  });

  it('does not read a bare family name as a versioned licence', () => {
    expect(describeLicense('CC-BY')).toEqual({ kind: LICENSE_KIND.UNRECOGNISED, label: 'CC-BY' });
  });
});
