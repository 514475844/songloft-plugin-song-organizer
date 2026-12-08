import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../static/core.js');

/* ---------- 序号前缀 / 证据拆分 ---------- */
test('stripIndex 剥多层序号前缀', () => {
  assert.equal(C.stripIndex('82.甜秘密'), '甜秘密');
  assert.equal(C.stripIndex('10.011. 浮夸'), '浮夸');
  assert.equal(C.stripIndex('03 - 你都在'), '你都在');
  assert.equal(C.stripIndex('3、晴天'), '晴天');
});

test('dashMatch 有证据才拆，绝不盲剥（OSU 误伤回归）', () => {
  // 头部命中 → 歌手 - 歌名
  assert.deepEqual(C.dashMatch(['Nekomata Master', 'squall'], ['Nekomata Master']),
    { title: 'squall', artist: 'Nekomata Master' });
  // 无证据 → 不拆
  assert.equal(C.dashMatch(['Nekomata Master', 'squall'], []), null);
  // 词内连字符不切段
  assert.equal(C.splitDash('Butter-Fly'), null);
  assert.deepEqual(C.dashMatch(C.splitDash('Butter-Fly - 和田光司'), ['和田光司']),
    { title: 'Butter-Fly', artist: '和田光司' });
});

/* ---------- stripNoise ---------- */
test('stripNoise 剥中文后缀噪声', () => {
  assert.equal(C.stripNoise('漠河舞厅 最好听版本'), '漠河舞厅');
  assert.equal(C.stripNoise('漠河舞厅-柳爽 最好听版本'), '漠河舞厅-柳爽');
  assert.equal(C.stripNoise('夏祭り(无损)'), '夏祭り');
  assert.equal(C.stripNoise('Paradise Cage (Live)'), 'Paradise Cage');
});

test('stripNoise 不误伤正常歌名（剥后太短不接受）', () => {
  assert.equal(C.stripNoise('Live'), 'Live');
  assert.equal(C.stripNoise('完整版'), '完整版');
  assert.equal(C.stripNoise('晴天'), '晴天');
});

test('stripNoise 可多层连续剥离', () => {
  assert.equal(C.stripNoise('歌名 (Live) 高音质版'), '歌名');
});

/* ---------- stripBookBrackets / splitCombined ---------- */
test('stripBookBrackets 去书名号', () => {
  assert.equal(C.stripBookBrackets('《漠河舞厅》'), '漠河舞厅');
});

test('splitCombined 有歌手提示时才拆', () => {
  assert.deepEqual(C.splitCombined('邓丽君-我只在乎你', ['邓丽君']), { artist: '邓丽君', title: '我只在乎你' });
  assert.deepEqual(C.splitCombined('我只在乎你-邓丽君', ['邓丽君']), { artist: '邓丽君', title: '我只在乎你' });
  assert.equal(C.splitCombined('于梓贝-夏天的风', []), null);
  assert.equal(C.splitCombined('于梓贝-夏天的风', ['粤语']), null);
  assert.equal(C.splitCombined('晴天', ['周杰伦']), null);
});

/* ---------- isJunkArtist ---------- */
test('垃圾歌手识别', () => {
  assert.equal(C.isJunkArtist('Hi-Res'), true);
  assert.equal(C.isJunkArtist('hi-res'), true);
  assert.equal(C.isJunkArtist('无损'), true);
  assert.equal(C.isJunkArtist('群星'), true);
  assert.equal(C.isJunkArtist('陈奕迅'), false);
  assert.equal(C.isJunkArtist(''), false);
});

/* ---------- parseSong（元数据修正核心） ---------- */
test('parseSong: 库字段干净则原样返回', () => {
  const r = C.parseSong({ title: '那女孩对我说', artist: '林俊杰', file_path: 'music/download/林俊杰/78.那女孩对我说 - 林俊杰.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: '那女孩对我说', artist: '林俊杰' });
});

test('parseSong: 序号+尾缀歌名、库歌手空 → 从文件名拆', () => {
  const r = C.parseSong({ title: '81.你都在 - 林俊杰', artist: '', file_path: 'music/download/林俊杰/81.你都在 - 林俊杰.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: '你都在', artist: '林俊杰' });
});

test('parseSong: 连写歌名 + 库歌手匹配 → 拆开', () => {
  const r = C.parseSong({ title: '邓丽君-我只在乎你', artist: '邓丽君', file_path: 'music/download/car/精选700首/邓丽君-我只在乎你.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: '我只在乎你', artist: '邓丽君' });
});

test('parseSong: 连写拆不开且父目录是通用目录 → skip', () => {
  const r = C.parseSong({ title: '于梓贝-夏天的风', artist: '', file_path: 'music/download/car/粤语/于梓贝-夏天的风.mp3' });
  assert.equal(r.skip, true);
  assert.match(r.reason, /找不到歌手/);
});

test('parseSong: 垃圾歌手丢弃走父目录兜底', () => {
  const r = C.parseSong({ title: '只要平凡-张杰', artist: 'Hi-Res', file_path: 'music/bili/Hi-Res/只要平凡-张杰.m4a' });
  // 父目录 Hi-Res 也是垃圾 → 连写拆不开 → skip
  assert.equal(r.skip, true);
});

test('parseSong: 垃圾歌手丢弃后从文件名空格连字拆', () => {
  const r = C.parseSong({ title: '只要平凡 - 张杰', artist: 'Hi-Res', file_path: 'music/bili/Hi-Res/只要平凡 - 张杰.m4a' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: '只要平凡', artist: '张杰' });
});

test('parseSong: 书名号+噪声后缀清洗（库歌手保留）', () => {
  const r = C.parseSong({ title: '《漠河舞厅》- 柳爽 最好听版本', artist: '放下那个孩子', file_path: 'music/bili/放下那个孩子/《漠河舞厅》- 柳爽 最好听版本.m4a' }, { noise: true });
  assert.equal(r.title, '漠河舞厅');
  assert.equal(r.artist, '放下那个孩子');
});

test('parseSong: 书名号模式 + 库歌手为垃圾 → 采用尾段歌手', () => {
  const r = C.parseSong({ title: '《漠河舞厅》- 柳爽 最好听版本', artist: 'Hi-Res', file_path: 'music/bili/Hi-Res/《漠河舞厅》- 柳爽 最好听版本.m4a' }, { noise: true });
  assert.equal(r.title, '漠河舞厅');
  assert.equal(r.artist, '柳爽');
});

test('parseSong: 关闭噪声开关仍剥书名号', () => {
  const r = C.parseSong({ title: '《漠河舞厅》- 柳爽 最好听版本', artist: '放下那个孩子', file_path: 'music/bili/放下那个孩子/《漠河舞厅》- 柳爽 最好听版本.m4a' }, { noise: false });
  assert.equal(r.title, '漠河舞厅');
});

test('parseSong: 无歌手且父目录通用 → skip', () => {
  const r = C.parseSong({ title: '晴天', artist: '', file_path: 'music/download/晴天.mp3' });
  assert.equal(r.skip, true);
});

test('parseSong: 父目录兜底为歌手', () => {
  const r = C.parseSong({ title: '51.Prove It', artist: '蔡依林', file_path: 'music/download/蔡依林/51.Prove It.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: 'Prove It', artist: '蔡依林' });
});

test('parseSong: 尾缀含 _ 多人合作整体作为歌手', () => {
  const r = C.parseSong({ title: '期待爱', artist: '', file_path: 'music/download/林俊杰/84.期待爱 - 林俊杰 _ 金莎.mp3' });
  assert.equal(r.title, '期待爱');
  assert.equal(r.artist, '林俊杰 _ 金莎');
});

/* ---------- OSU「歌手 - 歌名」误伤回归（v0.2.0 曾把歌名剥丢） ---------- */
test('parseSong: OSU 正常标题按头部歌手拆出歌名', () => {
  const r = C.parseSong({ title: 'Nekomata Master - squall', artist: 'Nekomata Master', file_path: 'music/OSU音乐/Nekomata Master - squall.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: 'squall', artist: 'Nekomata Master' });
});

test('parseSong: 无证据的「A - B」标题不动歌名只剥噪声', () => {
  const r = C.parseSong({ title: 'S3RL feat Sara - Techno Kitty (Full)', artist: 'S3RL', file_path: 'music/OSU音乐/S3RL feat Sara - Techno Kitty.mp3' });
  assert.deepEqual({ title: r.title, artist: r.artist }, { title: 'S3RL feat Sara - Techno Kitty', artist: 'S3RL' });
});

/* ---------- buildMetaPlans ---------- */
test('buildMetaPlans: 只列有变化的歌', () => {
  const songs = [
    { id: 1, title: '那女孩对我说', artist: '林俊杰', file_path: 'music/download/林俊杰/78.那女孩对我说 - 林俊杰.mp3' },
    { id: 2, title: '81.你都在 - 林俊杰', artist: '', file_path: 'music/download/林俊杰/81.你都在 - 林俊杰.mp3' },
    { id: 3, title: '晴天', artist: '', file_path: 'music/download/晴天.mp3' },
  ];
  const res = C.buildMetaPlans(songs, ['download/林俊杰']);
  assert.equal(res.plans.length, 1);
  assert.equal(res.plans[0].id, 2);
  assert.equal(res.plans[0].title, '你都在');
  assert.equal(res.plans[0].old_artist, '');
  assert.equal(res.skipped.length, 0); // id=3 不在范围内
});

test('buildMetaPlans: 范围过滤', () => {
  const songs = [
    { id: 1, title: '邓丽君-我只在乎你', artist: '邓丽君', file_path: 'music/download/car/精选700首/邓丽君-我只在乎你.mp3' },
    { id: 2, title: 'a', artist: 'b', file_path: 'music/OSU音乐/x/a - b.mp3' },
  ];
  const res = C.buildMetaPlans(songs, ['OSU音乐/x']);
  assert.equal(res.plans.length, 0);
});

/* ---------- buildFilePlans ---------- */
test('buildFilePlans: target_path 相对 music 根 + 歌手归目录', () => {
  const songs = [{ id: 1, title: '81.你都在 - 林俊杰', artist: '', file_path: 'music/download/林俊杰/81.你都在 - 林俊杰.mp3' }];
  const res = C.buildFilePlans(songs, ['download/林俊杰'], { mode: 'ta', groupByArtist: true, keepIndex: false });
  assert.equal(res.plans.length, 1);
  assert.equal(res.plans[0].target_path, 'download/林俊杰/你都在 - 林俊杰.mp3');
});

test('buildFilePlans: 插件来源歌不移动文件', () => {
  const songs = [{ id: 1, title: '只要平凡-张杰', artist: 'Hi-Res', plugin_entry_path: 'bili', file_path: 'music/bili/Hi-Res/只要平凡-张杰.m4a' }];
  const res = C.buildFilePlans(songs, ['bili/Hi-Res'], { mode: 'ta', groupByArtist: true });
  assert.equal(res.plans.length, 0);
  assert.equal(res.skipped.length, 1);
  assert.match(res.skipped[0].reason, /插件来源/);
});

test('buildFilePlans: 批内同名去重加后缀（同目录同名）', () => {
  const songs = [
    { id: 1, title: 'same', artist: 'A', file_path: 'music/d1/same1.mp3' },
    { id: 2, title: 'same', artist: 'A', file_path: 'music/d1/same2.mp3' },
  ];
  const res = C.buildFilePlans(songs, ['d1'], { mode: 'ta', groupByArtist: true });
  assert.equal(res.plans.length, 2);
  assert.equal(res.plans[0].target_path, 'd1/A/same - A.mp3');
  assert.equal(res.plans[1].target_path, 'd1/A/same - A (2).mp3');
});

test('buildFilePlans: 已是目标名则不列', () => {
  const songs = [{ id: 1, title: '晴天', artist: '周杰伦', file_path: 'music/download/周杰伦/晴天 - 周杰伦.mp3' }];
  const res = C.buildFilePlans(songs, ['download/周杰伦'], { mode: 'ta', groupByArtist: true });
  assert.equal(res.plans.length, 0);
});

test('buildFilePlans: 保留序号', () => {
  const songs = [{ id: 1, title: '81.你都在 - 林俊杰', artist: '', file_path: 'music/download/林俊杰/81.你都在 - 林俊杰.mp3' }];
  const res = C.buildFilePlans(songs, ['download/林俊杰'], { mode: 'ta', groupByArtist: false, keepIndex: true });
  assert.equal(res.plans[0].target_path, 'download/林俊杰/81. 你都在 - 林俊杰.mp3');
});

/* ---------- 撤销 ---------- */
test('metaUndoBody: 旧歌手非空回传旧值', () => {
  assert.deepEqual(C.metaUndoBody({ old_title: 'a', old_artist: 'b', title: 'x', artist: 'y' }), { title: 'a', artist: 'b' });
});
test('metaUndoBody: 旧歌手为空时显式清空', () => {
  assert.deepEqual(C.metaUndoBody({ old_title: 'a', old_artist: '', title: 'x', artist: 'y' }), { title: 'a', clear_fields: ['artist'] });
});
test('fileUndoItem: 回到原路径', () => {
  assert.deepEqual(C.fileUndoItem({ id: 7, from: 'music/a/b.mp3' }), { id: 7, target_path: 'music/a/b.mp3' });
});

/* ---------- scope ---------- */
test('scopeOf 返回逐层前缀范围', () => {
  assert.deepEqual(C.scopeOf('music/download/car/粤语/x.mp3'), ['download', 'download/car', 'download/car/粤语']);
  assert.deepEqual(C.scopeOf('music/download/x.mp3'), ['download']);
  assert.deepEqual(C.scopeOf('a.mp3'), ['(根目录)']);
});

test('inScopes: 勾选任一前缀层即命中', () => {
  assert.equal(C.inScopes('music/download/car/粤语/x.mp3', ['download/car/粤语']), true);
  assert.equal(C.inScopes('music/download/car/粤语/x.mp3', ['download']), true);
  assert.equal(C.inScopes('music/download/car/粤语/x.mp3', ['download/car']), true);
  assert.equal(C.inScopes('music/download/car/中文/y.mp3', ['download/car/粤语']), false);
  assert.equal(C.inScopes('music/OSU音乐/x.mp3', ['download']), false);
});
