/**
 * song-organizer 核心逻辑（纯函数，无 DOM 依赖）
 * 同时供浏览器（window.OrgCore）与 node --test（module.exports）使用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrgCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  function normKey(s) {
    return (s || '').replace(/^﻿/, '').replace(/[\s　]+/g, '').trim().toLowerCase();
  }

  /* 父目录里不算歌手的通用目录名 */
  var GENERIC_DIRS = {
    '': 1, download: 1, 'download (1)': 1, music: 1, music1: 1, cache: 1, tmp: 1,
    songs: 1, '歌曲': 1, '专辑': 1, '新建文件夹': 1, unknown: 1,
    'osu音乐': 1, osu: 1, '粤语': 1, '中文': 1, '英文': 1, '日语': 1, '日文': 1,
    '韩语': 1, '韩文': 1, '原声': 1, ost: 1, soundtrack: 1, '无损': 1,
    '音乐': 1, '伴奏': 1, mp3: 1, flac: 1, '320kbps': 1, common: 1
  };

  /* 歌手字段里的垃圾值（B站搬运/下载工具写入），出现即视为「没有歌手」 */
  var JUNK_ARTISTS = {
    'hi-res': 1, 'hires': 1, '无损': 1, '无损音乐': 1, '高音质': 1, '高清音质': 1,
    '纯音乐': 1, 'unknown': 1, '未知': 1, '未知歌手': 1, '无': 1, 'none': 1,
    'null': 1, 'n/a': 1, '群星': 1, 'various artists': 1, 'various': 1, '网络歌曲': 1,
    '音乐': 1, '歌曲': 1
  };
  function isJunkArtist(a) {
    return JUNK_ARTISTS[normKey(a)] === 1;
  }

  /* 剥多层序号前缀：82. / 10.011. / 03 - / 3、 */
  var INDEX_RE = /^\s*(?:\d+\s*[.、\-_]\s*)+/;
  function stripIndex(t) { return (t || '').replace(INDEX_RE, ''); }

  function keepPrefix(stem) {
    var m = (stem || '').match(INDEX_RE);
    return m ? m[0].trim() : '';
  }

  /* 尾部文字噪声（B站搬运曲常见），剥后剩 ≥2 字才接受 */
  var NOISE_WORDS = '最好听(?:的)?版本?|最好听的版本|无损(?:音质|音乐|版)?|高[清音]质(?:版)?|' +
    '完整版?|纯享(?:版)?|现场(?:版)?|歌词版|官方(?:MV|完整版?)?|高清MV|伴奏版?|动效版?';
  var NOISE_TAIL_RE = new RegExp('[\\s·\\-_]*(' + NOISE_WORDS + ')$');
  var NOISE_PAREN_RE = new RegExp('[\\s]*[（(]([^（）()]{1,16})[）)]$');
  var NOISE_PAREN_WORDS = new RegExp('^(?:' + NOISE_WORDS +
    '|(?:Live|live|Remix|Cover|DJ|MV|HD|伴奏|翻唱|合唱|Full|Long|Short|TV|Game|Extend(?:ed)?|Ver(?:sion)?\\.?)版?)$');

  function stripNoise(t) {
    var prev = null, cur = (t || '').trim();
    while (cur && cur !== prev) {
      prev = cur;
      var m = cur.match(NOISE_TAIL_RE);
      if (m && cur.slice(0, m.index).trim().length >= 2) { cur = cur.slice(0, m.index).trim(); continue; }
      var p = cur.match(NOISE_PAREN_RE);
      if (p && NOISE_PAREN_WORDS.test(p[1]) && cur.slice(0, p.index).trim().length >= 2) {
        cur = cur.slice(0, p.index).trim(); continue;
      }
    }
    return cur;
  }

  /* 书名号只是装饰，去掉字符本身 */
  function stripBookBrackets(t) { return (t || '').replace(/[《》〖〗「」『』]/g, '').trim(); }

  /**
   * 连写拆分「A-B」：只在已知歌手（或父目录名）能对上其中一端时才拆，
   * 两端都对不上就不拆（绝不瞎猜）。
   */
  function splitCombined(t, hints) {
    var m = (t || '').match(/^(.{1,80})[-–—](.{1,80})$/);
    if (!m) return null;
    var a = m[1].trim(), b = m[2].trim();
    if (!a || !b || !normKey(a) || !normKey(b)) return null;
    var ka = normKey(a), kb = normKey(b);
    var list = Array.isArray(hints) ? hints : [hints];
    for (var i = 0; i < list.length; i++) {
      var kh = normKey(list[i]);
      if (!kh) continue;
      if (kh === ka) return { artist: a, title: b };
      if (kh === kb) return { artist: b, title: a };
    }
    return null;
  }

  /* 按「空格-空格」连字符切段（Butter-Fly、44teru-k 这类词内连字符不受影响） */
  function splitDash(t) {
    if (!t || !/\s[-–—]\s/.test(t)) return null;
    var segs = t.split(/\s+[-–—]\s+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return !!s; });
    return segs.length >= 2 ? segs : null;
  }

  /* 「A - B」证据匹配：一端命中歌手/父目录提示才拆，绝不盲剥 */
  function dashMatch(segs, hints) {
    if (!segs || segs.length < 2) return null;
    var head = segs[0], tail = segs[segs.length - 1];
    for (var i = 0; i < hints.length; i++) {
      var kh = normKey(hints[i]);
      if (!kh) continue;
      /* 头部命中 → 歌手 - 歌名 */
      if (normKey(head) === kh && segs.slice(1).join(' - ').trim())
        return { title: segs.slice(1).join(' - '), artist: hints[i] };
      /* 尾部命中 → 歌名 - 歌手 */
      if (normKey(tail) === kh && segs.slice(0, -1).join(' - ').trim())
        return { title: segs.slice(0, -1).join(' - '), artist: hints[i] };
      /* 尾段含提示词为独立词（如「林俊杰 _ 金莎」）：整段留作歌手，保住合作者信息 */
      var toks = tail.split(/[\s_·|]+/);
      for (var j = 0; j < toks.length; j++)
        if (normKey(toks[j]) === kh && tail.length <= 40)
          return { title: segs.slice(0, -1).join(' - '), artist: tail };
    }
    return null;
  }

  /* 从 file_path 取文件名主干与父目录 */
  function stemOf(fp) {
    var parts = (fp || '').replace(/\\/g, '/').split('/');
    return { stem: (parts[parts.length - 1] || '').replace(/\.[^.]+$/, ''), parent: parts.length >= 2 ? parts[parts.length - 2] : '' };
  }

  /**
   * 解析一首歌的干净 (title, artist)。
   * 信息来源优先级：库字段（歌手垃圾值丢弃）→ 文件名「歌名 - 作者」→ 连写拆分 → 父目录名。
   * 解析不出返回 {skip:true, reason}；解析成功返回 {title, artist}。
   * opts.noise: 是否剥后缀噪声（默认 true）
   */
  function parseSong(song, opts) {
    opts = opts || {};
    var fp = song.file_path || '';
    var st = stemOf(fp);
    var rawTitle = (song.title || '').trim().replace(/\.(mp3|flac|m4a|wav|ape|ogg|aac|wma)$/i, '');
    var rawArtist = (song.artist || '').trim();

    var a = (isJunkArtist(rawArtist) || /[\ufffd]/.test(rawArtist)) ? '' : rawArtist;
    var t = rawTitle;
    var hints = [];
    if (a) hints.push(a);
    if (st.parent && !GENERIC_DIRS[normKey(st.parent)] && !/[\ufffd]/.test(st.parent)) hints.push(st.parent);

    /* B站特有格式「《歌名》 - 尾段」：书名号内容即歌名，
       尾段仅当库歌手缺失时作候选（库歌手可用时保留库值） */
    var biliM = rawTitle.match(/^《(.+?)》\s*[-–—]\s*(.+)$/);
    if (biliM) {
      t = biliM[1].trim();
      if (!a) {
        var cand = stripNoise(stripBookBrackets(biliM[2].trim()));
        if (cand && cand.length <= 24 && !isJunkArtist(cand)) a = cand;
      }
    } else {
      t = stripIndex(rawTitle || st.stem);
      /* 「A - B」证据拆分：一端命中歌手/父目录才拆，绝不盲剥，
         避免把「歌手 - 歌名」的正常标题改坏 */
      var hit = dashMatch(splitDash(t), hints);
      if (hit) {
        t = hit.title;
        var ha = hit.artist;
        if (ha && !isJunkArtist(ha) &&
            (!a || normKey(ha).indexOf(normKey(a)) >= 0 || normKey(a).indexOf(normKey(ha)) >= 0)) a = ha;
      } else {
        /* 无空格连写拆分（同样需证据） */
        var sp = splitCombined(t, hints);
        if (sp && !isJunkArtist(sp.artist)) { t = sp.title; if (!a) a = sp.artist; }
      }
    }
    /* 歌手兜底 1：库歌手缺失时用文件名。父目录命中头部 → 「歌手 - 歌名」；
       否则按下载惯例「歌名 - 作者」取尾段 */
    if (!a) {
      var ssegs = splitDash(st.stem);
      if (ssegs) {
        var r2 = ssegs[ssegs.length - 1];
        var head2 = ssegs.slice(0, -1).join(' - ').trim();
        var pKey = (st.parent && !GENERIC_DIRS[normKey(st.parent)]) ? normKey(st.parent) : '';
        if (pKey && normKey(ssegs[0]) === pKey && ssegs.slice(1).join(' - ').trim()) {
          t = stripIndex(ssegs.slice(1).join(' - '));
          a = st.parent.trim();
        } else if (r2 && r2.length <= 24 && !isJunkArtist(r2) && head2) {
          t = stripIndex(head2);
          a = r2;
        }
      }
    }
    if (!t || /[\ufffd]/.test(t)) return { skip: true, reason: '标题缺失或乱码' };

    /* 标题清洗与噪声剥离（书名号是纯装饰，总是剥；后缀噪声由开关控制） */
    t = stripBookBrackets(t).trim();
    if (opts.noise !== false) { t = stripNoise(t); }
    if (!t || t.length < 1) return { skip: true, reason: '清洗后标题为空' };

    /* 歌手兜底 2：父目录名 */
    if (!a && st.parent && !GENERIC_DIRS[normKey(st.parent)] && !isJunkArtist(st.parent) && !/[\ufffd]/.test(st.parent)) a = st.parent.trim();
    if (!a) return { skip: true, reason: '找不到歌手（标签/文件名/父目录均无）' };

    /* 连写没拆开：保持原样瞎整理只会更乱，交人工 */
    if (/[-–—]/.test(t) && !/\s[-–—]\s/.test(t) && normKey(t) === normKey(stripIndex(rawTitle || st.stem))) {
      return { skip: true, reason: '标题含连写（如 歌手-歌名）无法可靠拆分，需人工处理' };
    }
    return { title: t, artist: a };
  }

  /* ---------------- 范围 ---------------- */
  /**
   * 一首歌所属的所有目录范围（路径前缀，逐层）。
   * 例：music/download/car/粤语/x.mp3 → ['download', 'download/car', 'download/car/粤语']
   * 勾选任一层即覆盖其下全部歌曲。
   */
  function scopesOf(fp) {
    var p = (fp || '').replace(/\\/g, '/').split('/');
    if (p[0] === 'music') p = p.slice(1);
    var out = [];
    for (var i = 0; i <= p.length - 2; i++) {
      var s = p.slice(0, i + 1).join('/');
      if (s && out.indexOf(s) < 0) out.push(s);
    }
    if (!out.length) out.push('(根目录)');
    return out;
  }
  function inScopes(fp, sel) {
    var list = scopesOf(fp);
    for (var i = 0; i < list.length; i++) {
      if (sel.indexOf(list[i]) >= 0) return true;
    }
    return false;
  }

  /* ---------------- 元数据修正计划 ---------------- */
  /**
   * 返回 {plans, skipped}
   * plan: {id, title, artist, old_title, old_artist, file_path}
   * 只列「清洗结果与库字段不同」的歌；实际写库由 UI 调 PUT /songs/{id}/tags。
   */
  function buildMetaPlans(songs, scopes, opts) {
    var plans = [], skipped = [];
    (songs || []).forEach(function (s) {
      var fp = s.file_path || '';
      if (scopes && !inScopes(fp, scopes)) return;
      var r = parseSong(s, opts);
      if (r.skip) { skipped.push({ title: s.title || fp, reason: r.reason }); return; }
      var changed = normKey(r.title) !== normKey(s.title || '') || normKey(r.artist) !== normKey(s.artist || '');
      if (!changed) return;
      plans.push({
        id: s.id, title: r.title, artist: r.artist,
        old_title: s.title || '', old_artist: s.artist || '', file_path: fp
      });
    });
    return { plans: plans, skipped: skipped };
  }

  /* ---------------- 文件整理计划 ---------------- */
  function safeSeg(s) { return (s || '').replace(/[\\/:*?"<>|]/g, '_').trim(); }

  /**
   * 返回 {plans, skipped}
   * plan: {id, target_path, from}
   * 服务端 OrganizeItem 只认 target_path（相对 music 根，不带 music/ 前缀）。
   * 插件来源歌曲（plugin_entry_path 非空）不动文件。
   */
  function buildFilePlans(songs, scopes, cfg) {
    var used = {}, plans = [], skipped = [];
    (songs || []).forEach(function (s) {
      var fp = s.file_path || '';
      if (scopes && !inScopes(fp, scopes)) return;
      if (fp && fp.indexOf('music/') === 0) {
        /* 相对 music 根 */
      } else if (fp.indexOf('/') === 0) {
        skipped.push({ title: s.title || fp, reason: '绝对路径，无法整理' }); return;
      }
      if (s.plugin_entry_path) { skipped.push({ title: s.title || fp, reason: '插件来源歌曲，不移动文件' }); return; }
      var p = fp.replace(/\\/g, '/').split('/');
      var rel = (p[0] === 'music') ? p.slice(1) : p;
      var extM = fp.match(/\.([A-Za-z0-9]+)$/);
      var ext = extM ? extM[1] : '';
      var r = parseSong(s, cfg || {});
      if (r.skip) { skipped.push({ title: s.title || p[p.length - 1], reason: r.reason }); return; }
      var stem = stemOf(fp).stem;
      var pre = (cfg && cfg.keepIndex) ? keepPrefix(stem) : '';
      if (pre) pre += ' ';
      var base = (cfg && cfg.mode === 'at') ? (r.artist + ' - ' + r.title) : (r.title + ' - ' + r.artist);
      var dir;
      if (cfg && cfg.groupByArtist) dir = rel.slice(0, 1).join('/') + '/' + safeSeg(r.artist);
      else dir = rel.slice(0, rel.length - 1).join('/');
      if (!dir) dir = 'organize';
      var fname = safeSeg(pre + base);
      var target = dir + '/' + fname + (ext ? '.' + ext : '');
      var fpRel = fp.replace(/^music\//i, '');
      if (target === fpRel) return;
      var k = normKey(target), d = 1;
      while (used[k]) {
        d++;
        target = dir + '/' + fname + ' (' + d + ')' + (ext ? '.' + ext : '');
        k = normKey(target);
        if (d > 50) break;
      }
      used[k] = 1;
      plans.push({ id: s.id, target_path: target, from: fp });
    });
    return { plans: plans, skipped: skipped };
  }

  /* ---------------- 撤销请求体 ---------------- */
  /**
   * 元数据撤销：PUT /songs/{id}/tags 请求体。
   * 旧歌手为空时需显式 clear_fields（服务端空值跳过、不清空）。
   */
  function metaUndoBody(rec) {
    var body = { title: rec.old_title || rec.title };
    if (rec.old_artist) body.artist = rec.old_artist;
    else body.clear_fields = ['artist'];
    return body;
  }
  /* 文件撤销：POST /songs/organize 请求项 */
  function fileUndoItem(rec) { return { id: rec.id, target_path: rec.from }; }

  return {
    normKey: normKey,
    isJunkArtist: isJunkArtist,
    stripIndex: stripIndex,
    keepPrefix: keepPrefix,
    stripNoise: stripNoise,
    stripBookBrackets: stripBookBrackets,
    splitCombined: splitCombined,
    splitDash: splitDash,
    dashMatch: dashMatch,
    parseSong: parseSong,
    scopeOf: scopesOf,
    inScopes: inScopes,
    buildMetaPlans: buildMetaPlans,
    buildFilePlans: buildFilePlans,
    safeSeg: safeSeg,
    metaUndoBody: metaUndoBody,
    fileUndoItem: fileUndoItem,
    GENERIC_DIRS: GENERIC_DIRS,
    JUNK_ARTISTS: JUNK_ARTISTS
  };
});
