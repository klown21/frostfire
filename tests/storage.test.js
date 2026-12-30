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

test('camp progress and the mock store state are saved as plain JSON and read back', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.campProgress(), null);
  assert.equal(store.monetizeState(), null);

  const progress = { wood: 4, food: 2, medicine: 1, rescued: 3, upgrades: { beds: 1, firepit: 0, storage: 2 } };
  store.setCampProgress(progress);
  assert.deepEqual(createStore(storage).campProgress(), progress);

  const money = { owned: ['skin_ember', 'skin_aurora'], skin: 'skin_aurora', vehicle: 'vehicle_snowcat', removeAds: false };
  store.setMonetizeState(money);
  assert.deepEqual(createStore(storage).monetizeState(), money);
  assert.match(storage.data.get('frostfire.camp'), /"wood":4/);
  assert.match(storage.data.get('frostfire.monetize'), /"skin_aurora"/);
});

test('broken or non-object saved camp and store data is ignored', () => {
  assert.equal(createStore(memoryStorage({ 'frostfire.camp': '{oops' })).campProgress(), null);
  assert.equal(createStore(memoryStorage({ 'frostfire.monetize': 'nope' })).monetizeState(), null);
  assert.equal(createStore(memoryStorage({ 'frostfire.camp': '42' })).campProgress(), null);
});

test('camp progress and the mock store state survive missing or broken storage', () => {
  const none = createStore(undefined);
  assert.doesNotThrow(() => none.setCampProgress({ wood: 1 }));
  assert.equal(none.campProgress(), null);
  assert.doesNotThrow(() => none.setMonetizeState({ owned: [] }));
  assert.equal(none.monetizeState(), null);
});
