import test from 'node:test';
import assert from 'node:assert/strict';
import {applyLowResourceProfile, LOW_RESOURCE, SETTINGS_KEY, PROFILE_VERSION_KEY} from '../browser-platform/pages-performance.mjs';

function storage(initial={}) {
  const items = new Map(Object.entries(initial));
  return {getItem:key=>items.get(key)??null,setItem:(key,value)=>items.set(key,value)};
}
test('new browser receives low graphics settings',()=>{
  const data = storage();
  assert.equal(applyLowResourceProfile(data),'applied');
  assert.deepEqual(JSON.parse(data.getItem(SETTINGS_KEY)),LOW_RESOURCE);
});
test('existing preferences migrate once and unrelated settings remain',()=>{
  const data = storage({[SETTINGS_KEY]:JSON.stringify({lang:'zh-TW',master:.3,uiScale:1.2,fxQuality:'high'}), 'save-fixture':'preserved'});
  assert.equal(applyLowResourceProfile(data),'applied');
  const current = JSON.parse(data.getItem(SETTINGS_KEY));
  assert.deepEqual(current,{lang:'zh-TW',master:.3,uiScale:1.2,...LOW_RESOURCE});
  assert.equal(data.getItem('save-fixture'),'preserved');
  data.setItem(SETTINGS_KEY,JSON.stringify({...current,fpsLimit:60,damageNumbers:true}));
  assert.equal(applyLowResourceProfile(data),'already-applied');
  assert.equal(JSON.parse(data.getItem(SETTINGS_KEY)).fpsLimit,60);
  assert.equal(JSON.parse(data.getItem(SETTINGS_KEY)).damageNumbers,true);
});
test('malformed or blocked preferences are not overwritten',()=>{
  const data = storage({[SETTINGS_KEY]:'broken'});
  assert.equal(applyLowResourceProfile(data),'unavailable');
  assert.equal(data.getItem(SETTINGS_KEY),'broken');
  assert.equal(data.getItem(PROFILE_VERSION_KEY),null);
  assert.equal(applyLowResourceProfile({getItem(){throw Error('blocked')}}),'unavailable');
});
