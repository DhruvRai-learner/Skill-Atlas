(function (root, factory) {
  'use strict';
  const exported = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = exported;
  } else {
    const adapter = exported.createAdapter();
    root.SkillAtlasData = adapter;
    const bind = () => adapter.bindImportControls(root.document);
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', bind, {once: true});
    else bind();
  }
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
  const MAX_TEXT_BYTES = 1024 * 1024;
  const AGENTS = Object.freeze({
    google_antigravity: 'Antigravity',
    openai_codex: 'Codex',
    claude_code: 'Claude Code',
    gemini_cli: 'Gemini CLI',
    cursor: 'Cursor',
    github_copilot: 'GitHub Copilot',
    opencode: 'OpenCode'
  });
  const RISK = Object.freeze({LOW: 1, MODERATE: 2, ELEVATED: 3, UNKNOWN: 4});
  const COMPAT_STATUSES = ['verified', 'documented', 'adaptable', 'incompatible', 'unknown'];
  const AXES = ['domain', 'use_case_intent', 'workflow_stage', 'target_software', 'languages_frameworks', 'required_resources', 'compatible_agents', 'capabilities_security', 'inputs_outputs', 'operational_characteristics', 'quality_lifecycle'];
  const VALIDATIONS = ['file_exists', 'yaml_parsed', 'spec_compliant', 'resource_integrity', 'dependency_readiness', 'runtime_discovery', 'successful_activation', 'functional_execution'];
  const SECURITY_FIELDS = [
    'risk_level', 'trust_tier', 'py_file_count', 'sh_file_count', 'js_file_count',
    'ps_file_count', 'binary_file_count', 'md_file_count', 'network_access',
    'network_modules', 'credential_access', 'env_vars_read', 'destructive_filesystem',
    'destructive_patterns', 'subprocess_execution', 'subprocess_patterns',
    'dynamic_imports', 'markdown_findings', 'md_rule_count', 'md_rules'
  ];
  const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const isObj = val => val !== null && typeof val === 'object' && !Array.isArray(val);
  const own = (src, key, fb) => has(src, key) ? src[key] : fb;

  function fail(msg) { throw new Error('Invalid catalog: ' + msg); }
  function record(val, label) { if (!isObj(val)) fail(label + ' must be an object.'); return val; }
  function text(val, label, max = 12000) { if (typeof val !== 'string' || val.length > max) fail(label + ' must be text of at most ' + max + ' chars.'); return val; }
  function identifier(val, label) { if (typeof val !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(val)) fail(label + ' has invalid identifier.'); return val; }
  function strList(val, label, max = 256) {
    if (!Array.isArray(val) || val.length > max) fail(label + ' must be a bounded list.');
    return val.map(item => text(item, label + ' item', 4096));
  }
  function bool(val, label) { if (typeof val !== 'boolean') fail(label + ' must be boolean.'); return val; }
  function enumVal(val, allowed, label) { if (typeof val !== 'string' || !allowed.includes(val)) fail(label + ' has unsupported value.'); return val; }
  function nonNegInt(val, label, max = 1000000000) { if (!Number.isSafeInteger(val) || val < 0 || val > max) fail(label + ' must be a non-negative integer.'); return val; }

  function safeJSON(value, budget, depth = 0) {
    if (--budget.left < 0 || depth > 14) fail('audit data is too complex.');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') { if (!Number.isFinite(value)) fail('invalid number.'); return value; }
    if (typeof value === 'string') return text(value, 'audit text', 100000);
    if (Array.isArray(value)) {
      if (value.length > 20000) fail('audit list is too large.');
      return value.map(item => safeJSON(item, budget, depth + 1));
    }
    if (!isObj(value)) fail('unsupported value.');
    const out = Object.create(null);
    for (const k of Object.keys(value)) {
      if (BLOCKED_KEYS.has(k)) continue;
      if (k.length > 256) fail('audit key is too long.');
      out[k] = safeJSON(value[k], budget, depth + 1);
    }
    return out;
  }

  function normalizeCopyDiff(raw) {
    if (!isObj(raw)) return null;
    const range = Array.isArray(raw.file_count_range) && raw.file_count_range.length === 2
      ? [nonNegInt(raw.file_count_range[0], 'file_count_min'), nonNegInt(raw.file_count_range[1], 'file_count_max')]
      : [0, 0];
    return {
      identical_tree: Boolean(raw.identical_tree),
      unique_trees: nonNegInt(own(raw, 'unique_trees', 1), 'unique_trees'),
      different_skill_md: Boolean(raw.different_skill_md),
      description_differs: Boolean(raw.description_differs),
      file_count_range: range,
      size_delta_bytes: nonNegInt(Math.max(0, Number(own(raw, 'size_delta_bytes', 0)) || 0), 'size_delta_bytes'),
      scripts_differ: Boolean(raw.scripts_differ)
    };
  }

  function inferSourceTier(prov) {
    const p = String(prov || '').toLowerCase();
    if (p.includes('archive')) return 'archived';
    if (p.includes('shared agent')) return 'shared_agents';
    if (p.includes('built-in') || p.includes('system')) return 'builtin';
    if (p.includes('plugin:')) return 'plugin';
    if (p.includes('downloads zip')) return 'downloads_zip';
    if (p.includes('snapshot history')) return 'snapshot_history';
    if (p.includes('personal workspace')) return 'personal_workspace';
    if (p.includes('research reference')) return 'research_reference';
    if (p.includes('active') || p.includes('codex') || p.includes('claude') || p.includes('gemini') || p.includes('workspace')) return 'active_local';
    return 'other';
  }

  function normalizeCatalog(input) {
    const root = record(input, 'root');
    if (!Array.isArray(root.skills) || root.skills.length > 5000) fail('skills must be a list of at most 5,000 entries.');
    const budget = {left: 350000};
    const skillIds = new Set();
    const instanceIds = new Set();

    const skills = root.skills.map((value, skillIdx) => {
      const source = record(value, 'skill ' + (skillIdx + 1));
      const id = identifier(source.id, 'skill');
      if (skillIds.has(id)) fail('duplicate skill identifier.');
      skillIds.add(id);
      if (!Array.isArray(source.instances) || !source.instances.length || source.instances.length > 100) fail('each skill needs 1–100 instances.');

      const instances = source.instances.map(raw => {
        record(raw, 'instance');
        const iid = identifier(raw.id, 'instance');
        if (instanceIds.has(iid)) fail('duplicate instance identifier.');
        instanceIds.add(iid);
        if (instanceIds.size > 20000) fail('too many instances.');

        const metadataSrc = record(own(raw, 'metadata', {}), 'metadata');
        const metadata = Object.create(null);
        for (const k of ['name', 'description']) if (has(metadataSrc, k)) metadata[k] = text(metadataSrc[k], 'metadata ' + k);

        const validationSrc = record(own(raw, 'validation', {}), 'validation');
        const validation = Object.create(null);
        for (const k of VALIDATIONS) if (has(validationSrc, k)) validation[k] = text(validationSrc[k], 'validation state', 80);

        const secSrc = record(own(raw, 'security', {}), 'security');
        const security = Object.create(null);
        for (const k of SECURITY_FIELDS) if (has(secSrc, k)) security[k] = safeJSON(secSrc[k], budget);
        security.risk_level = enumVal(own(secSrc, 'risk_level', 'UNKNOWN'), Object.keys(RISK), 'instance risk');

        const taxSrc = record(own(raw, 'taxonomy', {}), 'instance taxonomy');
        const taxonomy = Object.create(null);
        for (const k of AXES) {
          if (!has(taxSrc, k)) continue;
          const axis = record(taxSrc[k], 'taxonomy axis');
          taxonomy[k] = {
            labels: strList(own(axis, 'labels', []), 'taxonomy labels'),
            evidence: strList(own(axis, 'evidence', []), 'taxonomy evidence', 512)
          };
        }
        const provenance = text(own(raw, 'provenance', 'Imported source'), 'provenance', 2048);
        const sourceTier = has(raw, 'source_tier') ? text(raw.source_tier, 'source_tier', 64) : inferSourceTier(provenance);
        return {
          id: iid,
          name: text(own(raw, 'name', source.name), 'instance name', 512),
          path: text(own(raw, 'path', ''), 'instance path', 32768),
          provenance,
          source_tier: sourceTier,
          source: text(own(raw, 'source', 'imported'), 'source', 512),
          host: text(own(raw, 'host', 'unknown'), 'host', 512),
          version: text(own(raw, 'version', ''), 'version', 128),
          file_count: nonNegInt(Math.max(0, Number(own(raw, 'file_count', 0)) || 0), 'file_count'),
          byte_size: nonNegInt(Math.max(0, Number(own(raw, 'byte_size', 0)) || 0), 'byte_size'),
          mtime: text(own(raw, 'mtime', ''), 'mtime', 128),
          metadata, validation, security, taxonomy,
          recorded_package_hash: own(raw, 'recorded_package_hash', null) === null ? null : text(raw.recorded_package_hash, 'recorded hash', 256),
          live_md_sha256: own(raw, 'live_md_sha256', null) === null ? null : text(raw.live_md_sha256, 'instruction hash', 256),
          available: bool(own(raw, 'available', false), 'snapshot availability'),
          evidence_date: text(own(raw, 'evidence_date', 'Not audited'), 'evidence date', 256),
          observed_state: text(own(raw, 'observed_state', 'Not runtime verified'), 'observed state', 512),
          package_verification: enumVal(own(raw, 'package_verification', 'NOT_CHECKED'), ['MATCH', 'CHANGED', 'UNAVAILABLE', 'NOT_CHECKED'], 'package verification'),
          package_verified_at: own(raw, 'package_verified_at', null) === null ? null : text(raw.package_verified_at, 'package audit date', 256)
        };
      });

      const declaredRisk = enumVal(own(source, 'risk', 'UNKNOWN'), Object.keys(RISK), 'skill risk');
      const risk = instances.reduce((acc, inst) => {
        const cand = inst.package_verification === 'CHANGED' ? 'UNKNOWN' : inst.security.risk_level;
        return RISK[cand] > RISK[acc] ? cand : acc;
      }, declaredRisk);

      const agents = strList(own(source, 'agents', []), 'compatible agents').filter(a => has(AGENTS, a));
      const compatRaw = isObj(own(source, 'compat', null)) ? source.compat : null;
      const compat = Object.create(null);
      for (const a of Object.keys(AGENTS)) {
        if (compatRaw && has(compatRaw, a) && COMPAT_STATUSES.includes(compatRaw[a])) {
          compat[a] = compatRaw[a];
        } else {
          compat[a] = agents.includes(a) ? 'documented' : 'unknown';
        }
      }

      const taxSrc = record(own(source, 'taxonomy', {}), 'skill taxonomy');
      const taxonomy = Object.create(null);
      for (const k of AXES) if (has(taxSrc, k)) taxonomy[k] = strList(taxSrc[k], 'skill taxonomy labels');

      const sourceTiers = Array.isArray(source.source_tiers)
        ? strList(source.source_tiers, 'source_tiers', 32)
        : [...new Set(instances.map(i => i.source_tier))];

      const copyDiff = normalizeCopyDiff(own(source, 'copy_diff', null));
      const activeConflict = has(source, 'active_conflict')
        ? bool(source.active_conflict, 'active_conflict')
        : instances.filter(i => ['active_local', 'shared_agents', 'builtin', 'plugin'].includes(i.source_tier)).length > 1;
      const diagRaw = isObj(own(source, 'diagnostics', null)) ? source.diagnostics : null;
      const desc = text(own(source, 'description', ''), 'description');
      const diagnostics = {
        broken_links: diagRaw ? nonNegInt(Math.max(0, Number(own(diagRaw, 'broken_links', 0)) || 0), 'broken_links') : 0,
        spec_issues: diagRaw ? nonNegInt(Math.max(0, Number(own(diagRaw, 'spec_issues', 0)) || 0), 'spec_issues') : 0,
        missing_desc: diagRaw ? Boolean(own(diagRaw, 'missing_desc', false)) : !desc.trim(),
        desc_len: diagRaw ? nonNegInt(Math.max(0, Number(own(diagRaw, 'desc_len', desc.length)) || 0), 'desc_len') : desc.length
      };

      return {
        id,
        name: text(source.name, 'skill name', 512),
        description: desc,
        aliases: strList(own(source, 'aliases', []), 'aliases'),
        domains: strList(own(source, 'domains', []), 'domains'),
        dependencies: strList(own(source, 'dependencies', []), 'dependencies'),
        software: strList(own(source, 'software', []), 'software'),
        agents,
        compat,
        risk,
        taxonomy,
        status: enumVal(own(source, 'status', instances.length > 1 ? 'Unverified copies' : 'Single'), ['Single', 'Duplicate', 'Variant', 'Unverified copies'], 'copy status'),
        active_conflict: activeConflict,
        source_tiers: sourceTiers,
        copy_diff: copyDiff,
        diagnostics,
        skl_id: has(source, 'skl_id') ? text(source.skl_id, 'skl_id', 32) : '',
        kind: has(source, 'kind') ? text(source.kind, 'kind', 32) : 'skill',
        deprecated: has(source, 'deprecated') ? bool(source.deprecated, 'deprecated') : false,
        redirect_to: has(source, 'redirect_to') ? text(source.redirect_to, 'redirect_to', 256) : '',
        indexed: bool(own(source, 'indexed', false), 'index flag'),
        instances
      };
    });

    const scanSrc = own(root, 'scan', []);
    if (!Array.isArray(scanSrc) || scanSrc.length > 256) fail('scan roots must be bounded.');
    const scan = scanSrc.map(raw => {
      record(raw, 'scan root');
      return {path: text(own(raw, 'path', ''), 'scan path', 32768), exists: bool(own(raw, 'exists', false), 'scan availability'), skills_found: nonNegInt(own(raw, 'skills_found', 0), 'scan count')};
    });

    const relRaw = own(root, 'relations', []);
    const relations = Array.isArray(relRaw) ? relRaw.slice(0, 1000).filter(r => isObj(r) && typeof r.a === 'string' && typeof r.b === 'string' && ['complements', 'alternative_to'].includes(r.type)).map(r => ({a: r.a.slice(0, 256), b: r.b.slice(0, 256), type: r.type})) : [];
    const udRaw = isObj(own(root, 'update_diff', null)) ? root.update_diff : null;
    const update_diff = udRaw ? safeJSON(udRaw, budget) : null;

    return {
      skills,
      agents: {...AGENTS},
      scan,
      relations,
      update_diff,
      meta: isObj(own(root, 'meta', null)) ? safeJSON(root.meta, budget) : {},
      errors: strList(own(root, 'errors', []), 'catalog warnings', 1000),
      evidence: safeJSON(record(own(root, 'evidence', {}), 'evidence'), budget),
      live_audit: safeJSON(record(own(root, 'live_audit', {}), 'package audit'), budget),
      loaded_at: text(own(root, 'loaded_at', 'Date not supplied'), 'catalog date', 256),
      library: text(own(root, 'library', 'Imported catalog'), 'library label', 32768),
      router_available: false,
      is_sample: bool(own(root, 'is_sample', false), 'sample flag'),
      is_bundled: bool(own(root, 'is_bundled', false), 'bundled flag'),
      index_documents: nonNegInt(own(root, 'index_documents', 0), 'index document count'),
      browser_edition: true
    };
  }

  // ---- Browser BM25 + Synonym Search Engine ----
  const STOPWORDS = new Set([
    'a', 'an', 'the', 'to', 'for', 'with', 'and', 'or', 'of', 'in', 'on', 'at', 'by',
    'is', 'it', 'be', 'as', 'this', 'that', 'from', 'into', 'how', 'do', 'i', 'my', 'me',
    'want', 'need', 'please', 'use', 'using', 'used', 'help', 'make', 'build', 'create',
    'skill', 'skills', 'app', 'tool', 'tools'
  ]);

  const SYNONYMS = Object.freeze({
    'c++': ['cpp', 'cxx'],
    cpp: ['c++', 'cxx'],
    'c#': ['csharp', 'dotnet'],
    csharp: ['c#', 'dotnet'],
    portfolio: ['frontend', 'design', 'ui', 'website', 'layout', 'tailwind'],
    website: ['frontend', 'web', 'nextjs', 'react', 'ui'],
    webpage: ['frontend', 'web', 'html', 'css'],
    android: ['kotlin', 'compose', 'gradle', 'adb', 'mobile'],
    mobile: ['android', 'ios', 'swift', 'swiftui', 'xcode'],
    video: ['youtube', 'shorts', 'reel', 'remotion', 'ffmpeg', 'broll', 'edit', 'editing', 'manim'],
    shorts: ['youtube', 'video', 'reel', 'caption'],
    reel: ['youtube', 'video', 'shorts', 'audio', 'sound'],
    youtube: ['video', 'shorts', 'reel', 'transcript'],
    pyq: ['gate', 'exam', 'study', 'revision', 'ece'],
    gate: ['pyq', 'exam', 'ece', 'study', 'revision'],
    exam: ['gate', 'pyq', 'study', 'revision', 'ssc', 'rrb'],
    notes: ['obsidian', 'notion', 'onenote', 'vault', 'markdown'],
    obsidian: ['vault', 'notes', 'canvas', 'markdown', 'defuddle'],
    vault: ['obsidian', 'notes', 'knowledge'],
    diagram: ['mermaid', 'canvas', 'figjam', 'architecture'],
    slides: ['presentation', 'gslides', 'pptx', 'deck'],
    ppt: ['slides', 'presentation', 'gslides'],
    excel: ['spreadsheet', 'xlsx', 'csv'],
    security: ['audit', 'vulnerability', 'threat', 'auth', 'oauth', 'firewall'],
    a11y: ['accessibility', 'wcag', 'screen', 'aria'],
    accessibility: ['a11y', 'wcag', 'aria'],
    perf: ['performance', 'lighthouse', 'lcp', 'vitals', 'trace'],
    performance: ['perf', 'lighthouse', 'lcp', 'vitals', 'trace'],
    deploy: ['deployment', 'vercel', 'firebase', 'ci', 'hosting', 'cloudflare'],
    embedded: ['esp32', 'firmware', 'platformio', 'wokwi', 'electronics', 'hardware', 'pcb'],
    electronics: ['embedded', 'esp32', 'circuit', 'kicad', 'verilog', 'fpga'],
    test: ['testing', 'tdd', 'qa', 'e2e', 'playwright', 'pytest'],
    debug: ['debugging', 'diagnose', 'trace', 'troubleshoot', 'error'],
    browser: ['chrome', 'devtools', 'playwright', 'cdp', 'lcp'],
    pdf: ['document', 'docx', 'extract'],
    docs: ['gdocs', 'document', 'docx', 'markdown'],
    research: ['literature', 'arxiv', 'citation', 'search', 'context7'],
    ui: ['design', 'frontend', 'ux', 'component', 'css', 'figma', 'antislop'],
    design: ['ui', 'ux', 'figma', 'typography', 'layout', 'antislop']
  });

  function stem(w) {
    if (w.length <= 3) return w;
    if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
    if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
    if (w.endsWith('tion') && w.length > 6) return w.slice(0, -4) + 't';
    if (w.endsWith('ment') && w.length > 6) return w.slice(0, -4);
    if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
    if (w.endsWith('es') && w.length > 4 && /(ch|sh|x|z|s)es$/.test(w)) return w.slice(0, -2);
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
    return w;
  }

  function tokenize(value, keepSingle = false) {
    const raw = String(value || '').toLowerCase();
    // Preserve C++, C#, .js tokens before splitting
    const specials = [];
    if (/\bc\+\+/.test(raw)) specials.push('cpp', 'c++');
    if (/\bc#/.test(raw)) specials.push('csharp', 'c#');
    const parts = raw.match(/[\p{L}\p{N}]+(?:[+#.-][\p{L}\p{N}]+)*/gu) || [];
    const out = [];
    for (const p of parts) {
      const cleaned = p.replace(/^[.-]+|[.-]+$/g, '');
      if (cleaned.length > (keepSingle ? 0 : 1) && !STOPWORDS.has(cleaned)) {
        out.push(cleaned);
        const st = stem(cleaned);
        if (st !== cleaned && st.length > 1) out.push(st);
      }
      if (/[-_.]/.test(cleaned)) {
        for (const sub of cleaned.split(/[-_.]+/)) {
          if (sub.length > 1 && !STOPWORDS.has(sub)) {
            out.push(sub);
            const st = stem(sub);
            if (st !== sub && st.length > 1) out.push(st);
          }
        }
      }
    }
    return [...new Set([...specials, ...out])];
  }

  function buildSearchIndex(catalog) {
    const N = catalog.skills.length || 1;
    const docs = new Map();
    const df = new Map();
    let totalLen = 0;

    for (const s of catalog.skills) {
      const nameToks = tokenize(s.name, true);
      const aliasToks = tokenize(s.aliases.join(' '));
      const swToks = tokenize(s.software.join(' '));
      const domToks = tokenize(s.domains.join(' '));
      const depToks = tokenize(s.dependencies.join(' '));
      const descToks = tokenize(s.description);
      const provToks = tokenize(s.instances.map(i => (catalog.is_bundled ? '' : i.path) + ' ' + i.provenance).join(' '));

      const tf = new Map();
      const bump = (arr, w) => { for (const t of arr) tf.set(t, (tf.get(t) || 0) + w); };
      bump(nameToks, 4);
      bump(aliasToks, 3);
      bump(swToks, 2.5);
      bump(domToks, 2);
      bump(descToks, 1.5);
      bump(depToks, 0.8);
      bump(provToks, 0.6);

      let docLen = 0;
      for (const [term, count] of tf.entries()) {
        docLen += count;
        df.set(term, (df.get(term) || 0) + 1);
      }
      totalLen += docLen;
      const flat = [
        s.name, s.description, s.aliases.join(' '), s.domains.join(' '),
        s.software.join(' '), s.dependencies.join(' '), s.skl_id,
        s.instances.map(i => (catalog.is_bundled ? '' : i.path) + ' ' + i.provenance).join(' ')
      ].join(' ').toLowerCase();

      docs.set(s.id, {
        tf,
        docLen: docLen || 1,
        nameLower: s.name.toLowerCase(),
        nameSet: new Set(nameToks),
        aliasSet: new Set(aliasToks),
        swSet: new Set(swToks),
        domSet: new Set(domToks),
        flat
      });
    }

    const idf = new Map();
    for (const [t, c] of df.entries()) {
      idf.set(t, Math.log(1 + (N - c + 0.5) / (c + 0.5)));
    }
    return {docs, idf, avgLen: totalLen / N || 1};
  }

  const indexCache = new WeakMap();
  function getIndex(catalog) {
    let idx = indexCache.get(catalog);
    if (!idx) { idx = buildSearchIndex(catalog); indexCache.set(catalog, idx); }
    return idx;
  }

  function scoreSkill(skill, query, terms, idx, opts = {}) {
    const doc = idx.docs.get(skill.id);
    if (!doc) return null;
    const qLower = query.trim().toLowerCase();
    const k1 = 1.2, b = 0.75;
    let bm25 = 0;
    const directHits = [];
    const synHits = [];
    const uniqueQueryGroups = new Set();
    const countedDocTerms = new Set();

    // Only keep unique user-facing query tokens (skip duplicated stem variants)
    const rawTokens = [...new Set((qLower.match(/[\p{L}\p{N}]+(?:[+#.-][\p{L}\p{N}]+)*/gu) || []).filter(w => w.length > 1 && !STOPWORDS.has(w)))];
    if (/\bc\+\+/.test(qLower) && !rawTokens.includes('c++')) rawTokens.unshift('c++');
    if (/\bc#/.test(qLower) && !rawTokens.includes('c#')) rawTokens.unshift('c#');
    const iterTerms = rawTokens.length ? rawTokens : terms;

    for (const rawT of iterTerms) {
      const cands = [...new Set([rawT, stem(rawT)])];
      let bestTermScore = 0;
      let hitDirect = false;
      let bestDirectTerm = '';
      let hitSyn = '';
      let bestSynTerm = '';
      for (const c of cands) {
        if (doc.tf.has(c)) {
          const tf = doc.tf.get(c);
          const w = idx.idf.get(c) || 1;
          const sc = w * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.docLen / idx.avgLen))));
          if (sc > bestTermScore) { bestTermScore = sc; hitDirect = true; bestDirectTerm = c; }
        }
      }
      if (hitDirect) {
        directHits.push(rawT);
        uniqueQueryGroups.add(rawT);
        countedDocTerms.add(bestDirectTerm);
      } else {
        const syns = SYNONYMS[rawT] || SYNONYMS[stem(rawT)] || [];
        for (const syn of syns) {
          for (const c of [syn, stem(syn)]) {
            // Avoid double-counting a synonym that resolves to the same doc term already hit directly
            if (countedDocTerms.has(c)) continue;
            if (doc.tf.has(c)) {
              const tf = doc.tf.get(c);
              const w = idx.idf.get(c) || 0.8;
              const sc = 0.5 * w * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.docLen / idx.avgLen))));
              if (sc > bestTermScore) { bestTermScore = sc; hitSyn = `${rawT}→${syn}`; bestSynTerm = c; }
            }
          }
        }
        if (hitSyn) {
          synHits.push(hitSyn);
          uniqueQueryGroups.add(rawT);
          countedDocTerms.add(bestSynTerm);
        }
      }
      bm25 += bestTermScore;
    }

    const exact = qLower === doc.nameLower || (skill.skl_id && qLower === skill.skl_id.toLowerCase());
    const prefix = !exact && qLower.length >= 2 && doc.nameLower.startsWith(qLower);
    const substr = !exact && !prefix && qLower.length >= 2 && doc.flat.includes(qLower);

    const matchedCount = uniqueQueryGroups.size;
    if (opts.strict) {
      if (!exact && !prefix && matchedCount === 0) return null;
      if (!exact && !prefix && iterTerms.length >= 3 && matchedCount < Math.ceil(iterTerms.length * 0.5)) return null;
      if (!exact && !prefix && iterTerms.length === 2 && matchedCount < 1) return null;
    } else {
      if (!exact && !prefix && !substr && matchedCount === 0) return null;
    }

    let total = bm25;
    const reasons = [];
    if (exact) { total += 12; reasons.push('Exact name / ID match'); }
    else if (prefix) { total += 6; reasons.push('Name prefix match'); }
    else if (substr) { total += 2.5; }
    if (directHits.length) reasons.push('Matched: ' + directHits.slice(0, 6).join(', '));
    if (synHits.length) reasons.push('Related: ' + synHits.slice(0, 4).join(', '));
    if (skill.active_conflict) reasons.push('Has active duplicate/conflict copies');
    if (skill.deprecated && skill.redirect_to) reasons.push('Deprecated → consider ' + skill.redirect_to);
    if (skill.source_tiers.includes('active_local') || skill.source_tiers.includes('shared_agents')) total += 0.6;
    if (skill.deprecated) total *= 0.6;

    return {id: skill.id, score: Math.round(total * 100) / 100, reasons, directHits, synHits, exact};
  }

  function rankSearch(catalog, query) {
    const q = String(query || '').trim();
    if (!q) return null;
    const idx = getIndex(catalog);
    const terms = tokenize(q, true);
    const map = new Map();
    for (const s of catalog.skills) {
      const res = scoreSkill(s, q, terms, idx, {strict: false});
      if (res) map.set(s.id, res);
    }
    return map;
  }

  function recommend(catalog, parameters) {
    const query = parameters.get('q') || '';
    const agent = parameters.get('agent') || 'all';
    const maxRisk = parameters.get('risk') || 'ALL';
    const domain = parameters.get('domain') || '';
    const status = parameters.get('status') || '';
    const sourceTier = parameters.get('source') || '';
    const includeUnverified = parameters.get('include_unverified') !== '0';

    if (query.length > 500 || domain.length > 256 || (agent !== 'all' && !has(AGENTS, agent)) || !['ALL', 'LOW', 'MODERATE', 'ELEVATED'].includes(maxRisk)) {
      throw new Error('Choose valid search constraints.');
    }

    const idx = getIndex(catalog);
    const terms = tokenize(query, false);
    const queryTerms = terms.length ? terms : tokenize(query, true);
    const results = [];
    const excluded = {risk: 0, agent: 0, domain: 0, unverified: 0, status: 0, source: 0};

    if (queryTerms.length) {
      for (const s of catalog.skills) {
        const res = scoreSkill(s, query, queryTerms, idx, {strict: true});
        if (!res) continue;

        if (!includeUnverified) {
          const isUnverif = s.risk === 'UNKNOWN' || !s.agents.length || s.instances.some(i => i.package_verification === 'CHANGED') || s.source_tiers.every(t => ['snapshot_history', 'research_reference', 'personal_workspace'].includes(t));
          if (isUnverif) { excluded.unverified++; continue; }
        }
        if (maxRisk !== 'ALL' && RISK[s.risk] > RISK[maxRisk]) { excluded.risk++; continue; }
        if (agent !== 'all') {
          const st = s.compat?.[agent] || 'unknown';
          if (includeUnverified ? !['verified', 'documented', 'adaptable'].includes(st) : !['verified', 'documented'].includes(st)) {
            excluded.agent++;
            continue;
          }
        }
        if (domain && !s.domains.includes(domain)) { excluded.domain++; continue; }
        if (status && !(status === 'Conflict' ? s.active_conflict : status === 'Deprecated' ? s.deprecated : s.status === status)) { excluded.status++; continue; }
        if (sourceTier && !s.source_tiers.includes(sourceTier)) { excluded.source++; continue; }

        results.push({
          id: s.id,
          score: res.score,
          engine: 'Browser BM25 + synonyms',
          reasons: res.reasons.length ? res.reasons : ['Matched query terms']
        });
      }
    }

    results.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const topScore = results.length ? results[0].score : 0;
    const minScore = Math.max(0.8, topScore * 0.16);
    const top = results.filter(r => r.score >= minScore).slice(0, 20);
    const exclTotal = Object.values(excluded).reduce((a, b) => a + b, 0);

    return {
      outcome: top.length ? 'MATCH' : 'NO_MATCH',
      results: top,
      excluded,
      engine: 'Browser BM25 + synonyms',
      notice: `Matched locally with browser BM25 + synonyms (${top.length} shown${exclTotal ? `, ${exclTotal} filtered out` : ''}). Scores are ranking signals, not safety guarantees.`
    };
  }

  function abortError() {
    const err = new Error('The request was cancelled.');
    err.name = 'AbortError';
    return err;
  }
  function checkAbort(signal) { if (signal?.aborted) throw abortError(); }

  function browserPickTextFile() {
    if (typeof document === 'undefined') return Promise.reject(new Error('Source preview needs a browser file picker.'));
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,text/markdown';
      input.hidden = true;
      const finish = (file, err) => { input.remove(); err ? reject(err) : resolve(file); };
      input.addEventListener('change', () => input.files?.[0] ? finish(input.files[0]) : finish(null, new Error('No file selected.')), {once: true});
      input.addEventListener('cancel', () => finish(null, new Error('Source preview cancelled.')), {once: true});
      document.body.append(input);
      input.click();
    });
  }

  function createAdapter(options = {}) {
    let catalog = null;
    let importing = false;
    let instanceIds = new Set();
    const waiting = new Set();

    function status() {
      return {
        loaded: catalog !== null,
        skills: catalog?.skills.length || 0,
        instances: instanceIds.size,
        is_sample: catalog?.is_sample || false,
        is_bundled: catalog?.is_bundled || false,
        processing: 'browser memory only'
      };
    }

    function activateNormalized(normalized) {
      catalog = normalized;
      instanceIds = new Set(catalog.skills.flatMap(s => s.instances.map(i => i.id)));
      getIndex(catalog);
      for (const w of [...waiting]) w.resolve(catalog);
      const sum = status();
      options.onCatalogReady?.(sum);
      if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        globalThis.dispatchEvent(new CustomEvent('catalog-ready', {detail: sum}));
      }
      return sum;
    }

    function importBundled(obj) {
      if (importing) throw new Error('Catalog already loading.');
      importing = true;
      try {
        const normalized = normalizeCatalog(obj);
        return activateNormalized(normalized);
      } finally { importing = false; }
    }

    function waitForCatalog(signal) {
      checkAbort(signal);
      if (catalog) return Promise.resolve(catalog);
      return new Promise((resolve, reject) => {
        const waiter = {resolve: val => { cleanup(); resolve(val); }};
        const aborted = () => { cleanup(); reject(abortError()); };
        const cleanup = () => { waiting.delete(waiter); signal?.removeEventListener('abort', aborted); };
        waiting.add(waiter);
        signal?.addEventListener('abort', aborted, {once: true});
        if (signal?.aborted) aborted();
      });
    }

    async function importFile(file) {
      if (importing) throw new Error('A catalog is already being read.');
      importing = true;
      try {
        if (!file || typeof file.text !== 'function' || !Number.isFinite(file.size) || file.size < 0 || file.size > MAX_CATALOG_BYTES) {
          throw new Error('Choose a catalog JSON file no larger than 8 MB.');
        }
        const raw = await file.text();
        if (typeof raw !== 'string' || new TextEncoder().encode(raw).byteLength > MAX_CATALOG_BYTES) {
          throw new Error('The catalog exceeds the 8 MB limit.');
        }
        let parsed;
        try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); }
        catch { throw new Error('Choose a valid Skill Atlas catalog JSON file.'); }
        const normalized = normalizeCatalog(parsed);
        return activateNormalized(normalized);
      } finally { importing = false; }
    }

    async function request(path, {signal} = {}) {
      checkAbort(signal);
      if (typeof path !== 'string' || !path.startsWith('/api/') || path.length > 4096) throw new Error('Unsupported browser request.');
      const url = new URL(path, 'https://skill-atlas.invalid');
      if (!['/api/catalog', '/api/recommend', '/api/text'].includes(url.pathname)) throw new Error('Unsupported browser request.');
      const current = await waitForCatalog(signal);
      checkAbort(signal);
      if (url.pathname === '/api/catalog') return current;
      if (url.pathname === '/api/recommend') {
        const result = recommend(current, url.searchParams);
        checkAbort(signal);
        return result;
      }
      if (!instanceIds.has(url.searchParams.get('id'))) throw new Error('Unknown skill instance.');
      const pick = options.pickTextFile || browserPickTextFile;
      const file = await pick();
      checkAbort(signal);
      if (!file || typeof file.text !== 'function' || typeof file.name !== 'string' || !/\.md$/i.test(file.name) || !Number.isFinite(file.size) || file.size > MAX_TEXT_BYTES) {
        throw new Error('Choose a local Markdown (.md) file no larger than 1 MB.');
      }
      const contents = await file.text();
      checkAbort(signal);
      if (typeof contents !== 'string' || new TextEncoder().encode(contents).byteLength > MAX_TEXT_BYTES) {
        throw new Error('The source preview exceeds the 1 MB limit.');
      }
      return {text: 'User-selected file: ' + file.name + '\nNot verified against the imported local path. Displayed as untrusted plain text; nothing is executed.\n\n' + contents};
    }

    function bindImportControls(doc) {
      const input = doc.getElementById('catalogFile');
      if (!input || input.dataset.catalogBound) return;
      input.dataset.catalogBound = 'true';
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const error = doc.getElementById('importError');
        const progress = doc.getElementById('importStatus');
        if (error) { error.textContent = ''; error.hidden = true; }
        if (progress) progress.textContent = 'Reading the catalog on this device…';
        input.disabled = true;
        const buttons = ['importOpen', 'demoOpen'].map(id => doc.getElementById(id)).filter(Boolean);
        for (const b of buttons) b.disabled = true;
        try {
          const sum = await importFile(file);
          if (progress) progress.textContent = sum.skills + ' skill names and ' + sum.instances + ' copies loaded in this tab.';
        } catch (err) {
          if (error) {
            error.textContent = err.message.startsWith('Invalid catalog:')
              ? 'This file is not a supported Skill Atlas catalog JSON export.'
              : err.message;
            error.hidden = false;
          }
          if (progress) progress.textContent = 'Nothing was imported.';
          input.value = '';
        } finally {
          input.disabled = false;
          for (const b of buttons) b.disabled = false;
        }
      });
    }

    return Object.freeze({request, importFile, importBundled, status, bindImportControls, rankSearch, AGENTS, COMPAT_STATUSES});
  }

  return {createAdapter, normalizeCatalog, recommend, rankSearch, tokenize, MAX_CATALOG_BYTES, MAX_TEXT_BYTES, AGENTS, COMPAT_STATUSES};
});
