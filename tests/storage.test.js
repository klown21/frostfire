import test from 'node:test';
import assert from 'node:assert/strict';

import { createStore } from '../public/src/storage.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

test('best score starts at zero and is saved on the device', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.best(), 0);
  assert.equal(store.best(), 0, 'a missing value is not a best score');
  assert.equal(store.setBest(4), 4);
  assert.equal(store.best(), 4);
  assert.equal(createStore(storage).best(), 4, 'a new store on the same device reads it back');
});

test('garbage or negative stored values fall back to zero', () => {
  assert.equal(createStore(memoryStorage({ 'frostfire.best': 'abc' })).best(), 0);
  assert.equal(createStore(memoryStorage({ 'frostfire.best': '-3' })).best(), 0);
  assert.equal(createStore(memoryStorage({ 'frostfire.best': 'NaN' })).best(), 0);
  assert.equal(createStore(memoryStorage({ 'frostfire.best': '7.9' })).best(), 7);
});

test('sound is off by default and can be switched on and off', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.sound(), false);
  assert.equal(store.setSound(true), true);
  assert.equal(store.sound(), true);
  assert.equal(createStore(storage).sound(), true);
  store.setSound(false);
  assert.equal(store.sound(), false);
});

test('the Home Screen hint is remembered as seen after it was shown once', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.installHintSeen(), false);
  store.setInstallHintSeen();
  assert.equal(store.installHintSeen(), true);
  assert.equal(createStore(storage).installHintSeen(), true, 'a new store on the same device reads it back');
  assert.equal(createStore(memoryStorage({ 'frostfire.installHint': 'nope' })).installHintSeen(), false);
});

test('the game still works when storage is missing or throws', () => {
  const broken = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  const store = createStore(broken);
  assert.equal(store.best(), 0);
  assert.equal(store.setBest(5), 5);
  assert.equal(store.sound(), false);
  assert.equal(store.setSound(true), true);

  const none = createStore(undefined);
  assert.equal(none.best(), 0);
  assert.equal(none.setBest(2), 2);
  assert.equal(none.sound(), false);
  assert.equal(none.installHintSeen(), false);
  assert.doesNotThrow(() => none.setInstallHintSeen());
});
