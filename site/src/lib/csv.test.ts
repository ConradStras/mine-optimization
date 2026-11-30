import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('quotes cells that need it and keeps numbers plain', () => {
    expect(
      toCsv([
        ['a', 'b,c', 'say "hi"'],
        [1, 2.5, undefined],
      ]),
    ).toBe('a,"b,c","say ""hi"""\n1,2.5,');
  });
});
