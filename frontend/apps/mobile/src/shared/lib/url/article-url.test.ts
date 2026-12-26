import { ARTICLE_URL_MAX_LENGTH } from '@deckly/api-contract';
import { describe, expect, it } from 'vitest';

import { isLikelyArticleUrl, isRecordingUrl } from './article-url';

const atLength = (length: number): string => {
  const prefix = 'https://example.com/';

  return `${prefix}${'x'.repeat(length - prefix.length)}`;
};

describe('isLikelyArticleUrl — scheme allowlist', () => {
  it('refuses a javascript: url', () => {
    expect(isLikelyArticleUrl('javascript:alert(document.cookie)')).toBe(false);
  });

  it('refuses a javascript: url whatever its casing', () => {
    expect(isLikelyArticleUrl('JaVaScRiPt:alert(1)')).toBe(false);
  });

  it('refuses a javascript: url padded with a control character', () => {
    expect(isLikelyArticleUrl('java\tscript:alert(1)')).toBe(false);
  });

  it('refuses a data: url carrying a base64 document', () => {
    expect(isLikelyArticleUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toBe(
      false,
    );
  });

  it('refuses a file: url', () => {
    expect(isLikelyArticleUrl('file:///etc/passwd')).toBe(false);
  });

  it('refuses a file: url pointing at the app container', () => {
    expect(isLikelyArticleUrl('file:///var/mobile/Containers/Data/Application/')).toBe(false);
  });

  it('refuses a scheme-relative url', () => {
    expect(isLikelyArticleUrl('//example.com/article')).toBe(false);
  });

  it('accepts plain http and https', () => {
    expect(isLikelyArticleUrl('http://example.com/article')).toBe(true);
    expect(isLikelyArticleUrl('https://example.com/article')).toBe(true);
  });
});

describe('isLikelyArticleUrl — credentials and authority tricks', () => {
  it('refuses a url carrying a password in its userinfo', () => {
    expect(isLikelyArticleUrl('https://admin:hunter2@example.com/article')).toBe(false);
  });

  it('refuses a url whose userinfo impersonates a trusted host', () => {
    expect(isLikelyArticleUrl('https://www.youtube.com@evil.example/')).toBe(false);
  });

  it('refuses a bare host with no dot', () => {
    expect(isLikelyArticleUrl('http://localhost:8080/admin')).toBe(false);
  });

  it('refuses an ipv6 loopback literal', () => {
    expect(isLikelyArticleUrl('http://[::1]/')).toBe(false);
  });

  it('refuses a decimal-encoded loopback address', () => {
    expect(isLikelyArticleUrl('http://2130706433/')).toBe(false);
  });

  it('hands a dotted private address to the backend rather than refusing it', () => {
    expect(isLikelyArticleUrl('http://127.0.0.1:3000')).toBe(true);
    expect(isLikelyArticleUrl('http://169.254.169.254/latest/meta-data/')).toBe(true);
  });
});

describe('isLikelyArticleUrl — length', () => {
  it('accepts a url of exactly the contract maximum', () => {
    expect(isLikelyArticleUrl(atLength(ARTICLE_URL_MAX_LENGTH))).toBe(true);
  });

  it('refuses a url one character past the maximum', () => {
    expect(isLikelyArticleUrl(atLength(ARTICLE_URL_MAX_LENGTH + 1))).toBe(false);
  });

  it('measures the whole url, fragment included', () => {
    const base = atLength(ARTICLE_URL_MAX_LENGTH);

    expect(isLikelyArticleUrl(`${base}#'); DROP TABLE decks;--`)).toBe(false);
  });
});

describe('isRecordingUrl — host parsing, not substring matching', () => {
  it('accepts a youtube watch link', () => {
    expect(isRecordingUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
  });

  it('accepts a youtu.be short link', () => {
    expect(isRecordingUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
  });

  it('refuses a host that merely starts with youtube.com', () => {
    expect(isRecordingUrl('https://youtube.com.evil.example/watch?v=1')).toBe(false);
  });

  it('refuses a host that merely ends with youtube.com', () => {
    expect(isRecordingUrl('https://notyoutube.com/watch?v=1')).toBe(false);
  });

  it('refuses a url that hides the real host behind userinfo', () => {
    expect(isRecordingUrl('https://www.youtube.com@evil.example/')).toBe(false);
  });

  it('refuses a youtube link with no scheme', () => {
    expect(isRecordingUrl('youtube.com/watch?v=1')).toBe(false);
  });

  it('keeps a lookalike host out of the article branch too', () => {
    expect(isLikelyArticleUrl('https://www.youtube.com@evil.example/')).toBe(false);
  });
});

describe('an internationalised host', () => {
  const homograph = 'https://раypal.com/article';

  it('is accepted as an article', () => {
    expect(isLikelyArticleUrl(homograph)).toBe(true);
  });

  it('is accepted in its punycode form as well', () => {
    expect(isLikelyArticleUrl('https://xn--aypal-54d.com/article')).toBe(true);
  });

  it('is never routed as a recording', () => {
    expect(isRecordingUrl(homograph)).toBe(false);
  });
});
