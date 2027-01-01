import { phoneViewport } from './phoneSize';

const content =
  'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';

describe('phoneViewport', () => {
  it('draws everything smaller on a phone, held upright or not', () => {
    const small =
      'width=device-width, initial-scale=0.9, minimum-scale=0.9, maximum-scale=0.9, user-scalable=no, viewport-fit=cover';
    expect(phoneViewport(content, 393, 852)).toBe(small);
    expect(phoneViewport(content, 852, 393)).toBe(small);
  });

  it('leaves tablets and laptops as they are', () => {
    expect(phoneViewport(content, 820, 1180)).toBe(content);
    expect(phoneViewport(content, 1440, 900)).toBe(content);
  });
});
