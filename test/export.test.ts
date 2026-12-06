import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const script = path.join(root, 'scripts/export-mirror.py');

function fixture() {
  const directory = mkdtempSync(path.join(root, 'node_modules/export-test-'));
  const source = path.join(directory, 'source');
  const target = path.join(directory, 'mirror');
  mkdirSync(source); mkdirSync(target);
  const server = { version: '0.4.2', packages: [{ registryType: 'npm', identifier: 'hellohop-mcp', version: '0.4.2' }] };
  writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'hellohop-mcp', version: '0.4.2' }));
  writeFileSync(path.join(source, 'package-lock.json'), JSON.stringify({ version: '0.4.2', packages: { '': { version: '0.4.2' } } }));
  writeFileSync(path.join(source, 'server.json'), JSON.stringify(server));
  mkdirSync(path.join(source, 'src'));
  writeFileSync(path.join(source, 'src/brand.ts'), "export const SERVER_VERSION = '0.4.2';\n");
  expect(spawnSync('git', ['init', '-q', target]).status).toBe(0);
  expect(spawnSync('git', ['-C', target, 'remote', 'add', 'origin', 'https://github.com/socialgroundco/hellohop-mcp.git']).status).toBe(0);
  const runScript = (exporter: string, ...args: string[]) => spawnSync('python3', [exporter, '--source', source, '--mirror', target, ...args], {
    encoding: 'utf8', timeout: 10000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
  const run = (...args: string[]) => runScript(script, ...args);
  const mutatedScript = (before: string, after: string) => {
    const original = readFileSync(script, 'utf8');
    expect(original.split(before).length - 1).toBe(1);
    const mutated = original.replace(before, after);
    const file = path.join(directory, 'export-mutated.py');
    writeFileSync(file, mutated);
    expect(mutated !== original && readFileSync(file, 'utf8') === mutated).toBe(true);
    return file;
  };
  return { source, target, server, run, runScript, mutatedScript, clean: () => rmSync(directory, { recursive: true, force: true }) };
}

it('defaults to a read-only diff, validates versions, and can export all registry metadata locally', () => {
  const f = fixture();
  try {
    const result = f.run();
    expect(result.status, result.stderr).toBe(0);
    const diff = JSON.parse(result.stdout);
    expect(diff.mode).toBe('dry-run');
    expect(diff.positive_control).toBeGreaterThan(20);
    expect(diff.changes).toContainEqual(expect.objectContaining({ path: 'server.json', action: 'add' }));
    expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
    const applied = f.run('--apply');
    expect(applied.status, applied.stderr).toBe(0);
    expect(JSON.parse(readFileSync(path.join(f.target, 'server.json'), 'utf8'))).toEqual(f.server);
  } finally { f.clean(); }
});

it('refuses planted paths, hostnames, names and runtime-built secret shapes without disclosing them', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0); // Clean control precedes mutations.
    const samples = [
      '/' + ['Users', 'operator', 'private', 'repo'].join('/'),
      ['intern', 'al/edge/policy.go'].join(''),
      ['wa', 'gate'].join(''),
      ['wh', 'api'].join(''),
      ['box', '3'].join(''),
      'https://service.' + ['inter', 'nal'].join(''),
      'core.' + 'hellohop.app',
      ['sk', 'test', 'X'.repeat(24)].join('_'),
      ['whsec', 'X'.repeat(24)].join('_'),
    ];
    const file = path.join(f.source, 'src/injected.txt');
    for (const sample of samples) {
      writeFileSync(file, sample);
      expect(readFileSync(file, 'utf8') === sample).toBe(true); // Injection really applied.
      const rejected = f.run('--apply');
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('scan refused');
      expect((rejected.stdout + rejected.stderr).includes(sample)).toBe(false);
      expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
    }
    rmSync(file);
    expect(f.run().status).toBe(0);
  } finally { f.clean(); }
});

it('refuses banned names inside identifiers in both contents and filenames', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    const samples = [
      ['wa', 'gate_host'].join(''), ['WH', 'API_API_URL'].join(''),
      ['prefix', 'wa', 'gate', 'Suffix'].join(''), ['prefix', 'wh', 'api', 'Suffix'].join(''),
    ];
    for (const sample of samples) {
      for (const location of ['content', 'filename']) {
        const file = path.join(f.source, 'src', location === 'content' ? 'injected.txt' : sample + '.txt');
        const content = location === 'content' ? sample : 'ordinary public content';
        writeFileSync(file, content);
        expect(existsSync(file) && readFileSync(file, 'utf8') === content).toBe(true);
        const rejected = f.run('--apply');
        expect(rejected.status).toBe(1);
        expect(rejected.stderr).toContain('private_name');
        expect((rejected.stdout + rejected.stderr).includes(sample)).toBe(false);
        expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
        rmSync(file);
      }
    }
    expect(f.run().status).toBe(0);
  } finally { f.clean(); }
});

it.each(['zero-width', 'fullwidth', 'Cyrillic', 'Greek', 'UTF-16LE', 'UTF-16BE', 'UTF-8 BOM'])(
  'refuses Unicode-obfuscated banned names: %s', (variant) => {
    const f = fixture();
    try {
      expect(f.run().status).toBe(0); // Known-good tree FIRST.
      const plain = ['wa', 'gate'].join('');
      let sample = plain;
      if (variant === 'zero-width') sample = [...plain].join(String.fromCodePoint(0x200b));
      if (variant === 'fullwidth') sample = [...plain].map(c => String.fromCodePoint(c.charCodeAt(0) + 0xfee0)).join('');
      if (variant === 'Cyrillic') sample = plain.replaceAll('a', String.fromCodePoint(0x430));
      if (variant === 'Greek') sample = plain.replaceAll('a', String.fromCodePoint(0x3b1));
      let bytes = Buffer.from(sample);
      if (variant.startsWith('UTF-16')) {
        bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(plain, 'utf16le')]);
        if (variant === 'UTF-16BE') bytes.swap16();
      }
      if (variant === 'UTF-8 BOM') bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]);
      for (const location of variant.startsWith('UTF-') ? ['content'] : ['content', 'filename']) {
        const file = path.join(f.source, location === 'content' ? 'injected.txt' : sample + '.txt');
        writeFileSync(file, location === 'content' ? bytes : Buffer.from('public content'));
        expect(readFileSync(file).equals(location === 'content' ? bytes : Buffer.from('public content'))).toBe(true);
        const rejected = f.run('--apply');
        expect(rejected.status).toBe(1);
        expect(rejected.stderr).toContain('private_name');
        expect((rejected.stdout + rejected.stderr).includes(sample)).toBe(false);
        expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
        rmSync(file);
      }
      expect(f.run().status).toBe(0);
    } finally { f.clean(); }
  },
);

// Unicode 17 Default_Ignorable_Code_Point range boundaries, plus the review's
// CGJ / emoji and Mongolian variation-selector reproductions. Built at runtime.
it.each([
  '00AD', '034F', '061C', '115F', '1160', '17B4', '17B5',
  '180B', '180D', '180E', '180F', '200B', '200F', '202A', '202E',
  '2060', '206F', '3164', 'FE00', 'FE0F', 'FEFF', 'FFA0',
  '1BCA0', '1BCA3', '1D173', '1D17A',
  'E0001', 'E0020', 'E007F', 'E0100', 'E01EF',
])('refuses default-ignorable banned names: U+%s', hex => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0); // Known-good bootstrap FIRST.
    const sample = [...['wa', 'gate'].join('')].join(String.fromCodePoint(parseInt(hex, 16)));
    for (const location of ['content', 'filename']) {
      const file = path.join(f.source, location === 'content' ? 'README.md' : sample + '.txt');
      const content = location === 'content' ? sample : 'ordinary public content';
      writeFileSync(file, content);
      expect(existsSync(file) && readFileSync(file, 'utf8') === content).toBe(true);
      for (const args of [[], ['--apply']]) {
        const rejected = f.run(...args);
        expect(rejected.status).toBe(1);
        expect(rejected.stderr).toContain('private_name');
        expect((rejected.stdout + rejected.stderr).includes(sample)).toBe(false);
        expect(readdirSync(f.target)).toEqual(['.git']); // No destination writes.
      }
      rmSync(file);
    }
    expect(f.run().status).toBe(0);
  } finally { f.clean(); }
});

it('folds every Unicode default-ignorable code point in contents and paths', () => {
  // Independent Unicode property oracle; reserved code points cannot all be
  // filenames on macOS, so exercise the actual scanner with in-memory paths.
  const codepoints = Array.from({ length: 0x110000 }, (_, n) => n)
    .filter(n => /\p{Default_Ignorable_Code_Point}/u.test(String.fromCodePoint(n)));
  expect(codepoints.length).toBe(4174); // Positive control on the full walk.
  const result = spawnSync('python3', ['-c', `
import json, runpy, sys
module = runpy.run_path(sys.argv[1])
scan, Refusal = module['scan'], module['Refusal']
scan({'public.txt': b'ordinary public content'})  # Known-good FIRST.
plain = ''.join(('wa', 'gate'))
for point in json.load(sys.stdin):
    sample = chr(point).join(plain)
    for files in ({'public.txt': sample.encode()}, {sample + '.txt': b'public content'}):
        try:
            scan(files)
        except Refusal as error:
            assert 'private_name' in str(error), 'wrong refusal rule'
        else:
            raise AssertionError('accepted code point U+%04X' % point)
`, script], {
    input: JSON.stringify(codepoints), encoding: 'utf8', timeout: 10000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
  expect(result.status, result.stderr).toBe(0);
});

it('decodes clean BOM files and refuses malformed or unsupported encodings', () => {
  const f = fixture();
  const file = path.join(f.source, 'encoded.txt');
  try {
    expect(f.run().status).toBe(0);
    for (const bytes of [
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('public text', 'utf16le')]),
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('public text')]),
    ]) {
      writeFileSync(file, bytes);
      expect(readFileSync(file).equals(bytes)).toBe(true);
      expect(f.run().status).toBe(0);
    }
    for (const bytes of [Buffer.from([0xff, 0xfe, 0x61]), Buffer.from([0xff]), Buffer.from('public text', 'utf16le')]) {
      writeFileSync(file, bytes);
      expect(readFileSync(file).equals(bytes)).toBe(true);
      const rejected = f.run();
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('unsupported file encoding refused');
    }
  } finally { f.clean(); }
});

it('redacts runtime-built secrets from malformed CLI arguments on both output streams', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    const sample = ['whsec', 'X'.repeat(24)].join('_');
    for (const args of [[sample], ['--unknown=' + sample], ['--mirror'], ['--apply', '--dry-run', sample]]) {
      const rejected = f.run(...args);
      expect(rejected.status).not.toBe(0);
      expect(rejected.stdout.includes(sample)).toBe(false);
      expect(rejected.stderr.includes(sample)).toBe(false);
      expect(rejected.stderr).toContain('invalid command-line arguments');
    }
  } finally { f.clean(); }
});

it('executes positive controls and refuses a broken matcher even on a clean source', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    const broken = f.mutatedScript('re.compile(pattern.encode())',
      're.compile(b"(?!)") if name == "stripe_whsec" else re.compile(pattern.encode())');
    const rejected = f.runScript(broken, '--apply');
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain('positive control failed');
    expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
  } finally { f.clean(); }
});

it('refuses scanner exceptions without disclosing exception details', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    // Reach the authored-source scan, after the real controls have passed.
    const broken = f.mutatedScript('scan(authored)',
      'RULES["stripe_whsec"] = None; scan(authored)');
    const rejected = f.runScript(broken, '--apply');
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain('export refused: filesystem or local git failure');
    expect(rejected.stderr).not.toContain('AttributeError');
    expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
  } finally { f.clean(); }
});

it('refuses registry top-level and npm-package version drift before writing anything', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    for (const mutate of [
      (s: typeof f.server) => { s.version = '0.4.1'; },
      (s: typeof f.server) => { s.packages[0]!.version = '0.4.1'; },
    ]) {
      const changed = structuredClone(f.server); mutate(changed);
      expect(changed).not.toEqual(f.server);
      writeFileSync(path.join(f.source, 'server.json'), JSON.stringify(changed));
      const rejected = f.run('--apply');
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('version mismatch');
      expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('');
    }
  } finally { f.clean(); }
});

it.each([
  ['equal', '0.4.2', false],
  ['lower', '0.4.3', false],
  ['higher', '0.4.1', true],
  ['numeric patch order', '0.4.10', false],
  ['numeric minor order', '0.10.0', false],
  ['numeric major order', '10.0.0', false],
  ['lower minor', '0.3.99', true],
  ['prerelease', '0.4.2-rc.1', true],
  ['build metadata equality', '0.4.2+build.7', false],
] as const)('requires a strictly newer export version: %s', (_label, mirrorVersion, accepted) => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0); // Known-good empty mirror FIRST.
    const manifest = path.join(f.target, 'package.json');
    writeFileSync(manifest, JSON.stringify({ name: 'hellohop-mcp', version: mirrorVersion }));
    expect(JSON.parse(readFileSync(manifest, 'utf8')).version).toBe(mirrorVersion);
    const before = readFileSync(manifest, 'utf8');
    const result = f.run();
    expect(result.status).toBe(accepted ? 0 : 1);
    if (!accepted) {
      expect(result.stderr).toContain('export version must be newer than mirror version');
      const apply = f.run('--apply');
      expect(apply.status).toBe(1);
      expect(apply.stderr).toContain('export version must be newer than mirror version');
    }
    expect(readFileSync(manifest, 'utf8')).toBe(before);
    expect(spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString()).toBe('?? package.json\n');
  } finally { f.clean(); }
});

it.each(['missing', 'not-semver', '01.2.3', '0.4.2-01', '0.4.2+', '0.4.2-'])('refuses invalid mirror version: %s', version => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    writeFileSync(path.join(f.target, 'package.json'), JSON.stringify({ version: version === 'missing' ? undefined : version }));
    const rejected = f.run();
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain('invalid mirror package version');
  } finally { f.clean(); }
});

it.each(['00.4.3', '0.04.3', '0.4.03', '00.00.00', '\u0660.4.3'])(
  'refuses invalid bootstrap export version: %s', version => {
    const f = fixture();
    try {
      expect(f.run().status).toBe(0); // Known-good empty mirror FIRST.
      const manifests = {
        'package.json': { name: 'hellohop-mcp', version },
        'package-lock.json': { version, packages: { '': { version } } },
        'server.json': { version, packages: [{ registryType: 'npm', identifier: 'hellohop-mcp', version }] },
      };
      for (const [name, manifest] of Object.entries(manifests)) {
        const file = path.join(f.source, name);
        writeFileSync(file, JSON.stringify(manifest));
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(manifest);
      }
      const brand = `export const SERVER_VERSION = '${version}';\n`;
      writeFileSync(path.join(f.source, 'src/brand.ts'), brand);
      expect(readFileSync(path.join(f.source, 'src/brand.ts'), 'utf8') === brand).toBe(true);
      for (const args of [[], ['--apply']]) {
        const rejected = f.run(...args);
        expect(rejected.status).toBe(1);
        expect(rejected.stderr).toContain('invalid export package version');
        expect(readdirSync(f.target)).toEqual(['.git']);
      }
    } finally { f.clean(); }
  },
);

it('refuses a dirty mirror before applying the export', () => {
  const f = fixture();
  try {
    expect(f.run().status).toBe(0);
    // A valid older mirror reaches the dirty-tree guard, rather than failing
    // version validation first.
    writeFileSync(path.join(f.target, 'package.json'), JSON.stringify({ version: '0.4.1' }));
    expect(spawnSync('git', ['-C', f.target, 'add', 'package.json']).status).toBe(0);
    expect(spawnSync('git', ['-C', f.target, '-c', 'user.name=Export Test', '-c', 'user.email=export@example.invalid',
      'commit', '-qm', 'fixture']).status).toBe(0);
    expect(f.run().status).toBe(0);
    writeFileSync(path.join(f.target, 'keep.txt'), 'local work');
    const result = f.run('--apply');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('must be clean');
    expect(readFileSync(path.join(f.target, 'keep.txt'), 'utf8')).toBe('local work');
    const changes = spawnSync('git', ['-C', f.target, 'status', '--porcelain']).stdout.toString();
    expect(changes).toBe('?? keep.txt\n');
  } finally { f.clean(); }
});

it('refuses symlinks and unreadable source directories instead of silently skipping them', () => {
  const f = fixture();
  const blocked = path.join(f.source, 'blocked');
  try {
    expect(f.run().status).toBe(0);
    const link = path.join(f.source, 'linked.txt');
    symlinkSync(path.join(f.source, 'package.json'), link);
    expect(f.run().status).toBe(1);
    rmSync(link);
    mkdirSync(blocked);
    writeFileSync(path.join(blocked, 'hidden.txt'), 'must be read');
    chmodSync(blocked, 0);
    const result = f.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unreadable directory refused');
  } finally { if (existsSync(blocked)) chmodSync(blocked, 0o700); f.clean(); }
});
