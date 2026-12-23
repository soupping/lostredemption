'use strict';

/*
 * 用法示例：
 * node tools/sim/balance_runner.js --suite map-baseline --seed-set smoke --verify-replay --strict
 * node tools/sim/balance_runner.js --suite map-baseline --seed-set baseline --out C:\temp\lr-balance
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createGame, hashText, sourceSummary, stableStringify } = require('./balance_harness');
const { validateArtifacts, writeArtifacts } = require('./balance_report');
const { SUITES, getSuite } = require('./balance_suites');

const DEFAULT_SEED_FILE = path.join(__dirname, 'balance_seeds.json');

function printHelp() {
  console.log(`平衡测试底座\n\n` +
    `node tools/sim/balance_runner.js [选项]\n\n` +
    `  --suite <name>       suite 名称，默认 map-baseline\n` +
    `  --seed-file <file>  固定 seed JSON，默认 tools/sim/balance_seeds.json\n` +
    `  --seed-set <name>   seed 集合，默认 smoke\n` +
    `  --limit <n>         只取该集合前 n 个 seed（调试用）\n` +
    `  --out <directory>   输出目录，默认系统临时目录\n` +
    `  --verify-replay     每个 seed 再跑一次并比较结构化结果\n` +
    `  --strict            任一 suite 失败时以非 0 退出\n` +
    `  --list-suites       列出已注册 suite\n`);
}

function parseArgs(argv) {
  const args = { suite: 'map-baseline', seedFile: DEFAULT_SEED_FILE, seedSet: 'smoke', strict: false, verifyReplay: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--list-suites') args.listSuites = true;
    else if (arg === '--strict') args.strict = true;
    else if (arg === '--verify-replay') args.verifyReplay = true;
    else if (arg === '--worker') args.worker = true;
    else if (['--suite', '--seed-file', '--seed-set', '--limit', '--out', '--offset', '--count'].includes(arg)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} 缺少参数`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      args[key] = value;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (args.limit !== undefined) {
    args.limit = Number(args.limit);
    if (!Number.isInteger(args.limit) || args.limit <= 0) throw new Error('--limit 必须是正整数');
  }
  for (const key of ['offset', 'count']) {
    if (args[key] !== undefined) {
      args[key] = Number(args[key]);
      if (!Number.isInteger(args[key]) || args[key] < (key === 'count' ? 1 : 0)) {
        throw new Error(`--${key} 必须是${key === 'count' ? '正整数' : '非负整数'}`);
      }
    }
  }
  return args;
}

function loadSeeds(file, setName, limit) {
  const seedFile = path.resolve(file);
  const data = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  const seeds = data && data.sets && data.sets[setName];
  if (!Array.isArray(seeds) || !seeds.length) {
    throw new Error(`在 ${seedFile} 中找不到非空 seed 集合“${setName}”`);
  }
  const normalized = seeds.map((seed) => {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) {
      throw new Error(`seed 非法：${seed}`);
    }
    return seed >>> 0;
  });
  if (new Set(normalized).size !== normalized.length) throw new Error(`seed 集合“${setName}”含有重复值`);
  return { seedFile, seeds: limit ? normalized.slice(0, limit) : normalized };
}

function fingerprint(record) {
  const comparable = { ...record };
  delete comparable.replay;
  delete comparable.recordHash;
  return hashText(stableStringify(comparable));
}

function runOne(suite, seed) {
  let game = null;
  try {
    game = createGame(seed);
    const result = suite.run(game);
    if (!result || result.seed !== (seed >>> 0) || !result.suite) {
      throw new Error('suite 返回值必须包含 suite 与固定 seed');
    }
    result.recordHash = fingerprint(result);
    return result;
  } catch (error) {
    const result = {
      suite: suite.name || 'unknown',
      seed: seed >>> 0,
      ok: false,
      failures: ['suite-exception'],
      error: { name: error && error.name || 'Error', message: error && error.message || String(error) },
      metrics: {},
    };
    result.recordHash = fingerprint(result);
    return result;
  } finally {
    if (game) game.dispose();
  }
}

function runOneWithReplay(suite, seed, verifyReplay) {
  const record = runOne(suite, seed);
  if (verifyReplay) {
    const replay = runOne(suite, seed);
    record.replay = { verified: replay.recordHash === record.recordHash, replayHash: replay.recordHash };
    if (!record.replay.verified) {
      record.ok = false;
      record.failures = [...(record.failures || []), 'replay-mismatch'];
    }
    record.recordHash = fingerprint(record);
  }
  return record;
}

function runIsolated(suiteName, seedInfo, args) {
  const records = [];
  const batchSize = 20;
  for (let offset = 0; offset < seedInfo.seeds.length; offset += batchSize) {
    const childArgs = [__filename, '--worker', '--suite', suiteName, '--seed-file', seedInfo.seedFile,
      '--seed-set', args.seedSet, '--offset', String(offset), '--count', String(batchSize)];
    if (args.limit !== undefined) childArgs.push('--limit', String(args.limit));
    if (args.verifyReplay) childArgs.push('--verify-replay');
    const child = spawnSync(process.execPath, childArgs, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (child.error || child.status !== 0) {
      throw new Error(`测试批次 ${offset}–${Math.min(offset + batchSize, seedInfo.seeds.length) - 1} 失败：${child.error || child.stderr || child.status}`);
    }
    records.push(...JSON.parse(child.stdout));
  }
  return records;
}

function defaultOutput(suite) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(os.tmpdir(), 'lost-redemption-balance', `${suite}-${stamp}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { printHelp(); return; }
  if (args.listSuites) {
    Object.entries(SUITES).forEach(([name, suite]) => console.log(`${name}: ${suite.description}`));
    return;
  }
  const suite = getSuite(args.suite);
  suite.name = args.suite;
  const seedInfo = loadSeeds(args.seedFile, args.seedSet, args.limit);
  if (args.worker) {
    const selected = seedInfo.seeds.slice(args.offset || 0, (args.offset || 0) + (args.count || 20));
    process.stdout.write(JSON.stringify(selected.map((seed) => runOneWithReplay(suite, seed, args.verifyReplay))));
    return;
  }
  const summaryGame = createGame(seedInfo.seeds[0]);
  const build = sourceSummary(summaryGame.probe);
  summaryGame.dispose();

  const records = seedInfo.seeds.length > 20
    ? runIsolated(args.suite, seedInfo, args)
    : seedInfo.seeds.map((seed) => runOneWithReplay(suite, seed, args.verifyReplay));
  const failed = records.filter((record) => !record.ok).length;
  const outputDir = path.resolve(args.out || defaultOutput(args.suite));
  const meta = {
    schema: 2,
    generatedAt: new Date().toISOString(),
    suite: args.suite,
    suiteDescription: suite.description,
    seedFile: seedInfo.seedFile,
    seedFileHash: hashText(fs.readFileSync(seedInfo.seedFile)),
    seedSet: args.seedSet,
    seeds: seedInfo.seeds,
    verifyReplay: args.verifyReplay,
    recordCount: records.length,
    failedCount: failed,
    build,
    harnessHash: hashText(fs.readFileSync(path.join(__dirname, 'balance_harness.js'))),
    suiteHash: hashText(fs.readFileSync(path.join(__dirname, 'balance_suites.js'))),
    reportHash: hashText(fs.readFileSync(path.join(__dirname, 'balance_report.js'))),
    runnerHash: hashText(fs.readFileSync(__filename)),
  };
  const artifacts = writeArtifacts(outputDir, meta, records);
  validateArtifacts(artifacts, records.length);
  console.log(`平衡测试：${args.suite} · ${records.length} 个固定 seed · 失败 ${failed}`);
  console.log(`规则集：${build.rulesetHash.slice(0, 12)} · 源码：${build.sourceHash.slice(0, 12)}`);
  console.log(`结果：${outputDir}`);
  console.log(`文件：records.jsonl、records.csv、summary.csv、meta.json`);
  if (args.strict && failed) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(`balance runner 失败：${error && error.message || error}`);
  process.exitCode = 1;
}
