/**
 * 合并重复的核心逻辑（纯函数，可 node --test 测试）。
 * 数据来自服务端 GET /api/v1/songs/duplicates（按音频指纹分组）。
 * 合并动作：每组保留用户选中的一首，其余从曲库移除（默认不删物理文件）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DedupCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 每组的推荐保留价：音质高(bit_rate) > 文件大 > 加入早。返回得分越高越推荐保留。
  function keepScore(s) {
    var br = Number(s.bit_rate) || 0;
    var size = Number(s.file_size) || 0;
    return br * 1000000 + size;
  }

  // 为每组推荐保留曲目（音质最高，其次文件最大）
  function recommendKeep(groups) {
    return (groups || []).map(function (g) {
      var songs = g.songs || [];
      var best = null, bestScore = -1;
      songs.forEach(function (s) {
        var sc = keepScore(s);
        if (sc > bestScore) { bestScore = sc; best = s; }
      });
      return { fingerprint: g.fingerprint, keepId: best ? best.id : null, songs: songs };
    });
  }

  /**
   * 生成删除计划。
   * @param groups 重复组（含 songs）
   * @param choices {fingerprint: keepSongId} 用户为每组选的保留 ID；缺省用推荐
   * @param previewOnly true 时只返回计划不执行
   * @returns {items:[{id,title,artist,file_path,keepId,fingerprint}], ids:[...], undo:[...]}
   */
  function buildPlan(groups, choices, previewOnly) {
    choices = choices || {};
    var items = [], ids = [], undo = [];
    (groups || []).forEach(function (g) {
      var songs = g.songs || [];
      if (songs.length < 2) return;
      var keepId = choices[g.fingerprint];
      if (keepId == null) {
        var best = null, bestScore = -1;
        songs.forEach(function (s) {
          var sc = keepScore(s);
          if (sc > bestScore) { bestScore = sc; best = s; }
        });
        keepId = best ? best.id : null;
      }
      songs.forEach(function (s) {
        if (s.id === keepId) return;
        items.push({
          id: s.id, title: s.title, artist: s.artist, album: s.album,
          file_path: s.file_path, format: s.format, bit_rate: s.bit_rate,
          file_size: s.file_size, keepId: keepId, fingerprint: g.fingerprint
        });
        ids.push(s.id);
        // 撤销记录：保存完整歌曲信息，重扫后可核对
        undo.push({
          id: s.id, title: s.title, artist: s.artist, album: s.album,
          file_path: s.file_path, duration: s.duration
        });
      });
    });
    return { items: items, ids: ids, undo: undo, previewOnly: !!previewOnly };
  }

  // 汇总统计
  function summary(plan) {
    var bytes = 0;
    (plan.items || []).forEach(function (x) { bytes += Number(x.file_size) || 0; });
    return {
      groups: (plan.items || []).reduce(function (set, x) { set[x.fingerprint] = 1; return set; }, {}),
      count: (plan.items || []).length,
      bytes: bytes
    };
  }

  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  return {
    keepScore: keepScore,
    recommendKeep: recommendKeep,
    buildPlan: buildPlan,
    summary: summary,
    fmtSize: fmtSize
  };
});
