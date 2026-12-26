import { describe, expect, it } from 'vitest';

import { isHttpUrl } from './http-url';

describe('isHttpUrl', () => {
  it('accepts http and https', () => {
    expect(isHttpUrl('http://example.com/a.png')).toBe(true);
    expect(isHttpUrl('https://example.com/a.png')).toBe(true);
  });

  it('accepts whatever case the scheme arrives in', () => {
    expect(isHttpUrl('HTTPS://EXAMPLE.COM/A.PNG')).toBe(true);
  });

  it('refuses a local file url', () => {
    expect(isHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isHttpUrl('file:///var/mobile/Containers/Data/Application/db.sqlite')).toBe(false);
  });

  it('refuses an inline data url', () => {
    expect(isHttpUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(false);
  });

  it('refuses a javascript url', () => {
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
  });

  it('refuses an app or custom scheme', () => {
    expect(isHttpUrl('deckly://deck/1')).toBe(false);
    expect(isHttpUrl('ftp://example.com/a.png')).toBe(false);
  });

  it('refuses a scheme-relative url', () => {
    expect(isHttpUrl('//example.com/a.png')).toBe(false);
  });

  it('refuses a bare path', () => {
    expect(isHttpUrl('/media/a.png')).toBe(false);
    expect(isHttpUrl('../../a.png')).toBe(false);
  });

  it('refuses a scheme with no authority', () => {
    expect(isHttpUrl('http://')).toBe(false);
  });

  it('refuses an empty or blank value', () => {
    expect(isHttpUrl('')).toBe(false);
    expect(isHttpUrl('   ')).toBe(false);
  });

  it('refuses a url with whitespace smuggled into it', () => {
    expect(isHttpUrl('http://example.com/a .png')).toBe(false);
    expect(isHttpUrl('java\tscript:alert(1)')).toBe(false);
  });

  it('ignores surrounding whitespace', () => {
    expect(isHttpUrl('  https://example.com/a.png  ')).toBe(true);
  });
});
