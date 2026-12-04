import { describe, expect, it } from 'vitest';
import { compareVersions, pageAfterInstall, releasesSince, type Release } from '../lib/whatsnew';

const LIST: Release[] = [
  { version: '0.0.120', date: '', items: ['b'] },
  { version: '0.0.110', date: '', items: ['a'] },
];

describe('whatsnew', () => {
  it('compares versions by number, not text', () => {
    expect(compareVersions('0.0.99', '0.0.100')).toBe(-1);
    expect(compareVersions('0.1.0', '0.0.200')).toBe(1);
    expect(compareVersions('0.0.5', '0.0.5')).toBe(0);
  });
  it('opens the Welcome page on install', () => {
    expect(pageAfterInstall('install', undefined, '0.0.120', LIST)).toBe('welcome.html');
  });
  it("opens What's New only when an update crosses a major release", () => {
    expect(pageAfterInstall('update', '0.0.105', '0.0.112', LIST)).toBe('whatsnew.html?since=0.0.105');
    expect(pageAfterInstall('update', '0.0.111', '0.0.119', LIST)).toBeNull();
    expect(pageAfterInstall('update', '0.0.120', '0.0.120', LIST)).toBeNull();
    expect(pageAfterInstall('chrome_update', '0.0.1', '0.0.120', LIST)).toBeNull();
  });
  it('lists the major releases since the old version', () => {
    expect(releasesSince('0.0.100', '0.0.130', LIST).map((r) => r.version)).toEqual(['0.0.120', '0.0.110']);
    expect(releasesSince(undefined, '0.0.115', LIST).map((r) => r.version)).toEqual(['0.0.110']);
  });
  it('announces the shipped release reader when updating from 0.0.118', () => {
    expect(pageAfterInstall('update', '0.0.118', '0.0.119')).toBe('whatsnew.html?since=0.0.118');
    expect(releasesSince('0.0.118', '0.0.119').map((r) => r.version)).toEqual(['0.0.119']);
  });
});
