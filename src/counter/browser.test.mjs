import assert from 'node:assert/strict';
import test from 'node:test';
import { browserOf } from './browser.ts';

const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
for (const [ua, is] of [
  [ios+'Version/26.1 Mobile/15E148 Safari/604.1', 'safari 26'],
  [ios+'Mobile/22G86 Instagram 412.0.0.21 (iPhone15,2; iOS 18_6)', 'instagram 412'],
  [ios+'CriOS/143.0.0.0 Mobile/15E148 Safari/604.1', 'chrome 143'],
  [ios+'Mobile/15E148', 'ios_app 18'],
  [windows, 'chrome 143'],
  [windows+' Edg/143.0.0.0', 'edge 143'],
  [windows.replace('Safari', 'YaBrowser/25.12.0.0 Safari'), 'yandex 25'],
  ['Mozilla/5.0 (Linux; Android 15; K; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36', 'android_app 143'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 'firefox 146'],
  ['', 'other'],
]) test('a browser by its family: '+is, () => assert.equal(browserOf(ua), is));
