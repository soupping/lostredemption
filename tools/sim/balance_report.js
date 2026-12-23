'use strict';

/* 平衡结果的无依赖落盘与汇总。原始 JSONL 保留完整证据，CSV 方便表格查看。 */
const fs = require('fs');
const path = require('path');

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(file, rows) {
  const headers = [...rows.reduce((all, row) => {
    Object.keys(row).forEach((key) => all.add(key));
    return all;
  }, new Set())];
  const lines = [headers.map(csvCell).join(',')];
  rows.forEach((row) => lines.push(headers.map((key) => csvCell(row[key])).join(',')));
  fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
  return { headers, rows: rows.length };
}

function flatten(value, prefix = '', target = {}) {
  if (value === null || value === undefined || typeof value !== 'object' || Array.isArray(value)) {
    target[prefix] = Array.isArray(value) ? JSON.stringify(value) : value;
    return target;
  }
  Object.keys(value).sort().forEach((key) => {
    const next = prefix ? `${prefix}.${key}` : key;
    flatten(value[key], next, target);
  });
  return target;
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower);
}

function summaryRows(records) {
  const buckets = new Map();
  records.forEach((record) => {
    const flat = flatten({ ...(record.metrics || {}), signals: record.signals || {}, outcome: { ok: !!record.ok } });
    Object.entries(flat).forEach(([metric, value]) => {
      if (typeof value !== 'number' && typeof value !== 'boolean') return;
      const key = `${record.suite}\u0000${metric}`;
      if (!buckets.has(key)) buckets.set(key, { suite: record.suite, metric, values: [], bools: [] });
      const bucket = buckets.get(key);
      if (typeof value === 'boolean') bucket.bools.push(value);
      else if (Number.isFinite(value)) bucket.values.push(value);
    });
  });
  const rows = [...buckets.values()].map((bucket) => {
    if (bucket.bools.length) {
      const trueCount = bucket.bools.filter(Boolean).length;
      return {
        suite: bucket.suite,
        metric: bucket.metric,
        kind: 'boolean',
        count: bucket.bools.length,
        trueCount,
        trueRate: trueCount / bucket.bools.length,
      };
    }
    const values = bucket.values.slice().sort((a, b) => a - b);
    const sum = values.reduce((total, value) => total + value, 0);
    return {
      suite: bucket.suite,
      metric: bucket.metric,
      kind: 'number',
      count: values.length,
      mean: values.length ? sum / values.length : null,
      min: values[0] ?? null,
      p50: percentile(values, 0.5),
      p90: percentile(values, 0.9),
      max: values[values.length - 1] ?? null,
    };
  });
  const suites = [...new Set(records.map((record) => record.suite))];
  suites.forEach((suite) => {
    const selected = records.filter((record) => record.suite === suite);
    const failureNames = [...new Set(selected.flatMap((record) => record.failures || []))].sort();
    failureNames.forEach((name) => {
      const count = selected.filter((record) => (record.failures || []).includes(name)).length;
      rows.push({ suite, metric: `failure.${name}`, kind: 'failure', count: selected.length,
        trueCount: count, trueRate: count / selected.length });
    });
  });
  return rows.sort((a, b) => a.suite.localeCompare(b.suite) || a.metric.localeCompare(b.metric));
}

function writeArtifacts(outputDir, meta, records) {
  fs.mkdirSync(outputDir, { recursive: true });
  const jsonlPath = path.join(outputDir, 'records.jsonl');
  const rawCsvPath = path.join(outputDir, 'records.csv');
  const summaryCsvPath = path.join(outputDir, 'summary.csv');
  const metaPath = path.join(outputDir, 'meta.json');
  fs.writeFileSync(jsonlPath, `${records.map((record) => JSON.stringify(record)).join('\n')}\n`, 'utf8');
  const rawCsv = writeCsv(rawCsvPath, records.map((record) => flatten(record)));
  const summary = summaryRows(records);
  const summaryCsv = writeCsv(summaryCsvPath, summary);
  fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  return { jsonlPath, rawCsvPath, summaryCsvPath, metaPath, rawCsv, summaryCsv, summary };
}

function validateArtifacts(paths, expectedCount) {
  const jsonl = fs.readFileSync(paths.jsonlPath, 'utf8').trim();
  const records = jsonl ? jsonl.split(/\r?\n/).map((line) => JSON.parse(line)) : [];
  if (records.length !== expectedCount) {
    throw new Error(`JSONL 行数异常：期望 ${expectedCount}，得到 ${records.length}`);
  }
  if (!fs.existsSync(paths.rawCsvPath) || !fs.existsSync(paths.summaryCsvPath) || !fs.existsSync(paths.metaPath)) {
    throw new Error('报告文件不完整');
  }
  if (!records.every((record) => Number.isInteger(record.seed) && typeof record.suite === 'string')) {
    throw new Error('JSONL 缺少 suite 或固定 seed');
  }
  return { records };
}

module.exports = { flatten, summaryRows, validateArtifacts, writeArtifacts };
