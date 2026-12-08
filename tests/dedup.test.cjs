'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../static/dedup.js');

const groups = [
  { fingerprint: 'fp1', songs: [
    { id: 1, title: '晴天', artist: '周杰伦', file_path: '/a/晴天.mp3', format: 'mp3', bit_rate: 128, file_size: 5000000 },
    { id: 2, title: '晴天', artist: '周杰伦', file_path: '/b/晴天.flac', format: 'flac', bit_rate: 900, file_size: 30000000 },
    { id: 3, title: '晴天 (live)', artist: '周杰伦', file_path: '/c/晴天.flac', format: 'flac', bit_rate: 900, file_size: 28000000 },
  ]},
  { fingerprint: 'fp2', songs: [
    { id: 4, title: '江南', artist: '林俊杰', file_path: '/a/江南.mp3', format: 'mp3', bit_rate: 320, file_size: 9000000 },
    { id: 5, title: '江南', artist: '林俊杰', file_path: '/d/江南.mp3', format: 'mp3', bit_rate: 320, file_size: 9000000 },
  ]},
];

test('推荐保留音质最高的副本', () => {
  const rec = D.recommendKeep(groups);
  assert.equal(rec[0].keepId, 2); // flac 900k 最大
  assert.equal(rec[1].keepId, 4); // 同码率同大小，取第一首
});

test('生成删除计划：每组保留一首，其余移除', () => {
  const plan = D.buildPlan(groups, {}, false);
  assert.equal(plan.ids.length, 3); // 3 首移除 (3-1)+(2-1)
  assert.ok(!plan.ids.includes(2)); // 保留 id=2
  assert.ok(!plan.ids.includes(4)); // 保留 id=4
  assert.ok(plan.ids.includes(1) && plan.ids.includes(3) && plan.ids.includes(5));
  assert.equal(plan.undo.length, 3);
  assert.equal(plan.undo[0].file_path, '/a/晴天.mp3');
});

test('用户自定义保留 ID 生效', () => {
  const plan = D.buildPlan(groups, { fp1: 1 }, false);
  assert.ok(!plan.ids.includes(1));
  assert.ok(plan.ids.includes(2) && plan.ids.includes(3));
});

test('预览模式标记正确', () => {
  const plan = D.buildPlan(groups, {}, true);
  assert.equal(plan.previewOnly, true);
});

test('不满 2 首的组被跳过', () => {
  const g = [{ fingerprint: 'x', songs: [{ id: 9, title: '独苗', bit_rate: 128, file_size: 100 }] }];
  assert.equal(D.buildPlan(g, {}, false).ids.length, 0);
});

test('统计汇总：数量与字节数', () => {
  const plan = D.buildPlan(groups, {}, false);
  const st = D.summary(plan);
  assert.equal(st.count, 3);
  assert.equal(Object.keys(st.groups).length, 2);
  assert.equal(st.bytes, 5000000 + 28000000 + 9000000);
});

test('文件大小格式化', () => {
  assert.equal(D.fmtSize(512), '512 B');
  assert.equal(D.fmtSize(2048), '2.0 KB');
  assert.equal(D.fmtSize(5 * 1048576), '5.0 MB');
});
