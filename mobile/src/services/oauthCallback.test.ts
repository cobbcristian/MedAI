import assert from 'node:assert/strict';
import test from 'node:test';

import { providerFromSmartState } from './oauthCallbackClaim.ts';

test('reads the SMART provider prefix embedded in OAuth state', () => {
  assert.equal(providerFromSmartState('epic.abc123'), 'epic');
  assert.equal(providerFromSmartState('greenway.nonce-42'), 'greenway');
});

test('rejects empty suffixes and unknown providers instead of guessing Epic', () => {
  assert.equal(providerFromSmartState('epic.'), null);
  assert.equal(providerFromSmartState('greenway.'), null);
  assert.equal(providerFromSmartState('epic'), null);
  assert.equal(providerFromSmartState('quest.abc123'), null);
  assert.equal(providerFromSmartState('Epic.abc123'), null);
  assert.equal(providerFromSmartState(''), null);
  assert.equal(providerFromSmartState('not-a-provider'), null);
});
