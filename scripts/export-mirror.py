#!/usr/bin/env python3
"""Export the canonical MCP directory to a local public-repository clone.

Default: read-only JSON diff (file names, counts and hashes, never file bodies).
--apply only changes local files; this program never releases or contacts a service.
"""
import argparse
import difflib
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata

# Same secret/public-key shapes as the security scan, with runtime-only controls.
SHAPES = {
    'stripe_sk_rk': (r'(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}', 'sk_' + 'test_' + 'X' * 24),
    'stripe_whsec': (r'whsec_[A-Za-z0-9+/=]{10,}', 'whsec_' + 'X' * 24),
    'resend': (r're_[A-Za-z0-9_]{20,}', 're_' + 'X' * 24),
    'aws_akia': (r'AKIA[0-9A-Z]{16}', 'AKIA' + 'A' * 16),
    'github': (r'(?:gh[pos]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})', 'ghp_' + 'X' * 30),
    'slack': (r'xox[abpr]-[A-Za-z0-9-]{10,}', 'xoxb-' + '1' * 12),
    'telegram': (r'\b\d{8,10}:[A-Za-z0-9_-]{35}\b', '1234567890:' + 'X' * 35),
    'openai_anthropic': (r'sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}', 'sk-ant-' + 'X' * 24),
    'pem_private': (r'-----BEGIN [A-Z ]*PRIVATE KEY-----', '-----BEGIN ' + 'RSA PRIVATE KEY-----'),
    'jwt': (r'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.', 'eyJ' + 'a' * 12 + '.eyJ' + 'b' * 12 + '.sig'),
    'hh_acct': (r'hh_acct_[A-Za-z0-9_-]{16,}', 'hh_acct_' + 'X' * 24),
    'legacy_token': (r'wgw_[A-Za-z0-9_-]{16,}', 'wgw_' + 'X' * 24),
    'generic_assign': ('(?i)(?:secret|token|api_?key|password)["\\\']?\\s*[:=]\\s*["\\\'][A-Za-z0-9/+_-]{24,}', 'password = "' + 'X' * 26 + '"'),
    'stripe_pk': (r'pk_(?:live|test)_[A-Za-z0-9]{10,}', 'pk_' + 'test_' + 'X' * 24),
    'google_aiza': (r'AIza[0-9A-Za-z_-]{30,}', 'AIza' + 'X' * 35),
}
# Split removed names so the scanner can scan its own authored files too.
NAMES = [
    'wa' + 'gate', 'wh' + 'api', 'wa' + 'ha', 'bai' + 'leys',
    'evolution' + r'[-_ ]?api', 'green' + r'[-_ ]?api', 'ultra' + 'msg',
    'may' + 'tapi', 'chat' + r'[-_ ]?api', 'twi' + 'lio', '360' + 'dialog',
    'wa' + 'ti', 'gup' + 'shup', 'z' + r'[-_ ]?api', 'zo' + 'ko',
    'respond' + r'\.io', 'ven' + 'om',
]
LEAKS = {
    'private_name': (r'(?i)(?:' + '|'.join(NAMES) + r')', NAMES[0]),
    'private_path': (r'(?i)(?:/(?:Users|home|root|opt|srv|var|tmp|private)/|\b[A-Z]:[\\/]|~[/\\](?:\.cache|Developer|src)[/\\]|' + 'intern' + r'al[/\\])', '/' + 'Users/operator/' + 'private/repo'),
    'private_service_host': (r'(?i)\b(?!(?:api|www)\.hellohop\.app\b)(?:[a-z0-9-]+\.)+hellohop\.app\b', 'core.' + 'hellohop.app'),
    'private_host': (r'(?i)(?:\b(?:box[0-9]+)\b|\b[a-z0-9.-]+\.(?:internal|local|lan)\b|\b(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})\b)', 'service.' + 'internal'),
}
RULES = {name: re.compile(pattern.encode()) for name, (pattern, _) in {**SHAPES, **LEAKS}.items()}
# These three tests exercise other packages in the canonical repository. They
# remain tested there, and are the only authored files omitted from the mirror.
OMIT = {'test/plugin-bundle.test.ts', 'test/install-snippets.test.ts', 'test/public-routes.test.ts'}
GENERATED = {'node_modules', 'dist', '__pycache__'}


class Refusal(Exception):
    pass


class RedactedArgumentParser(argparse.ArgumentParser):
    def error(self, _message):
        # argparse's default error includes raw argv values, which may be secrets.
        raise Refusal('invalid command-line arguments')


# Common Cyrillic/Greek visual substitutes, folded after Unicode case folding.
# Numeric code points keep this scanner's own source plain and auditable.
CONFUSABLES = str.maketrans({
    0x0430: 'a', 0x0432: 'b', 0x0435: 'e', 0x043a: 'k',
    0x043c: 'm', 0x043d: 'h', 0x043e: 'o', 0x0440: 'p',
    0x0441: 'c', 0x0442: 't', 0x0443: 'y', 0x0445: 'x',
    0x0456: 'i', 0x0458: 'j', 0x0455: 's', 0x04cf: 'l',
    0x0501: 'd', 0x050d: 'g', 0x051d: 'w',
    0x03b1: 'a', 0x03b2: 'b', 0x03b5: 'e', 0x03b7: 'h',
    0x03b9: 'i', 0x03ba: 'k', 0x03bc: 'm', 0x03bd: 'v',
    0x03bf: 'o', 0x03c1: 'p', 0x03c4: 't', 0x03c5: 'y',
    0x03c7: 'x', 0x03c9: 'w', 0x03b6: 'z',
})


# Unicode 17 Default_Ignorable_Code_Point, including reserved ranges.
# https://www.unicode.org/Public/17.0.0/ucd/DerivedCoreProperties.txt
# Cf alone misses marks (CGJ / variation selectors), letters and unassigned
# ignorables. Keep the full property independent of Python's Unicode version.
DEFAULT_IGNORABLE = re.compile(
    '[\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5'
    '\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f'
    '\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8'
    '\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]')


def normalized_bytes(data):
    try:
        # UTF-16 requires a BOM; undecodable/binary files fail closed.
        encoding = 'utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'
        text = data.decode(encoding)
        if '\x00' in text:
            raise ValueError()
    except (UnicodeError, ValueError):
        raise Refusal('unsupported file encoding refused') from None
    text = DEFAULT_IGNORABLE.sub('', text)
    text = unicodedata.normalize('NFKC', text)
    text = ''.join(c for c in text if unicodedata.category(c) != 'Cf')
    return text.casefold().translate(CONFUSABLES).encode()


def hits(data):
    normalized = normalized_bytes(data)
    return [name for name, pattern in RULES.items() if pattern.search(data) or pattern.search(normalized)]


def scan(files):
    found = set()
    for name, data in files.items():
        found.update(hits(name.encode()))
        found.update(hits(data))
    if found:
        # No matched bytes, paths, excerpts, or exception bodies in diagnostics.
        raise Refusal('scan refused; rule IDs: ' + ', '.join(sorted(found)))


def positive_control():
    controls = {name: sample.encode() for name, (_, sample) in {**SHAPES, **LEAKS}.items()}
    # Every ban is live, including every removed brand spelling.
    for i, name in enumerate(NAMES):
        sample = re.sub(r'\[-_ \]\?', '', name).replace(r'\.', '.').encode()
        controls['name_' + str(i)] = sample
        controls['identifier_' + str(i)] = sample.upper() + b'_API_URL'
        controls['embedded_' + str(i)] = b'prefix' + sample + b'Suffix'
    for name, sample in controls.items():
        expected = name if name in RULES else 'private_name'
        if expected not in hits(sample):
            raise Refusal('positive control failed')
        try:
            scan({'control.txt': sample})
        except Refusal:
            continue
        raise Refusal('positive control did not refuse')
    return len(controls)


def collect(root):
    def walk_error(_error):
        raise Refusal('unreadable directory refused')

    out = {}
    for directory, dirs, files in os.walk(root, followlinks=False, onerror=walk_error):
        base = Path(directory)
        for name in dirs + files:
            if (base / name).is_symlink():
                raise Refusal('symlink refused')
        dirs[:] = sorted(d for d in dirs if d not in GENERATED and d != '.git')
        for name in sorted(files):
            if name == '.git':
                continue
            full = base / name
            if not full.is_file():
                raise Refusal('non-regular file refused')
            out[full.relative_to(root).as_posix()] = full.read_bytes()
    return out


def versions(files):
    try:
        pkg = json.loads(files['package.json'])
        lock = json.loads(files['package-lock.json'])
        server = json.loads(files['server.json'])
        version = pkg['version']
        npm = [p for p in server['packages'] if p['registryType'] == 'npm' and p['identifier'] == pkg['name']]
        match = re.search(rb"export const SERVER_VERSION\s*=\s*['\"]([^'\"]+)['\"]", files['src/brand.ts'])
        if not (re.fullmatch(r'\d+\.\d+\.\d+', version)
                and server['version'] == lock['version'] == lock['packages']['']['version'] == version
                and len(npm) == 1 and npm[0]['version'] == version
                and match and match[1].decode() == version):
            raise ValueError()
        return version
    except (KeyError, ValueError, TypeError):
        raise Refusal('version mismatch: package, lock, server, registry npm entry and server constant must agree') from None


def semver_key(value):
    # SemVer 2.0 precedence: numeric core, stable above prerelease, numeric
    # prerelease identifiers below lexical ones; build metadata has no weight.
    match = re.fullmatch(
        r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)'
        r'(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?'
        r'(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?', value)
    if not match:
        raise ValueError()
    identifiers = match[4].split('.') if match[4] is not None else []
    if any(part.isdigit() and len(part) > 1 and part.startswith('0') for part in identifiers):
        raise ValueError()
    prerelease = tuple((0, int(part)) if part.isdigit() else (1, part) for part in identifiers)
    return tuple(int(match[i]) for i in (1, 2, 3)) + (not identifiers, prerelease)


def require_newer_version(version, previous):
    try:
        exported = semver_key(version)
    except (ValueError, TypeError):
        raise Refusal('invalid export package version') from None
    if not previous:  # Bootstrap skips comparison, never validation.
        return
    try:
        current = semver_key(json.loads(previous['package.json'])['version'])
    except (KeyError, ValueError, TypeError):
        raise Refusal('invalid mirror package version') from None
    if exported <= current:
        raise Refusal('export version must be newer than mirror version')


def git(root, *args):
    result = subprocess.run(['git', '-C', str(root), *args], capture_output=True, timeout=10)
    if result.returncode:
        raise Refusal('local clone validation failed')
    return result.stdout.decode().strip()


def main():
    parser = RedactedArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument('--mirror', type=Path, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='write the reviewed export to the local clone only')
    mode.add_argument('--dry-run', action='store_true', help='read-only; the default')
    args = parser.parse_args()
    control_count = positive_control()
    source, mirror = args.source.resolve(), args.mirror.resolve()
    if source == mirror or source in mirror.parents or mirror in source.parents:
        raise Refusal('source and mirror must be separate trees')
    if not source.is_dir() or not mirror.is_dir() or not (mirror / '.git').exists():
        raise Refusal('source directory and local mirror clone required')
    if Path(git(mirror, 'rev-parse', '--show-toplevel')).resolve() != mirror:
        raise Refusal('mirror must be the clone root')
    remote = git(mirror, 'remote', 'get-url', 'origin')
    if remote.removesuffix('.git') not in ('https://github.com/socialgroundco/hellohop-mcp', 'git@github.com:socialgroundco/hellohop-mcp'):
        raise Refusal('unexpected mirror origin')
    authored = collect(source)
    scan(authored)  # Includes the omitted integration tests and file names.
    version = versions(authored)
    exported = {name: data for name, data in authored.items() if name not in OMIT}
    previous = collect(mirror)
    # Only names are returned for the old tree; never echo its file bodies.
    scan({name: b'' for name in previous})
    require_newer_version(version, previous)
    changes = []
    for name in sorted(exported.keys() | previous.keys()):
        before, after = previous.get(name), exported.get(name)
        if before == after:
            continue
        delta = difflib.SequenceMatcher(None, (before or b'').splitlines(), (after or b'').splitlines()).get_opcodes()
        changes.append({'path': name, 'action': 'add' if before is None else 'delete' if after is None else 'modify',
                        'added': sum(b2 - b1 for tag, a1, a2, b1, b2 in delta if tag in ('insert', 'replace')),
                        'removed': sum(a2 - a1 for tag, a1, a2, b1, b2 in delta if tag in ('delete', 'replace')),
                        'sha256': hashlib.sha256(after).hexdigest() if after is not None else None})
    if args.apply:
        if git(mirror, 'status', '--porcelain', '--untracked-files=all'):
            raise Refusal('local mirror must be clean before applying')
        if any((mirror / name).exists() for name in GENERATED):
            raise Refusal('remove generated directories from the local mirror before applying')
        # All validation and scanning finish before the first destination write.
        for item in changes:
            target = mirror / item['path']
            if item['action'] == 'delete':
                target.unlink()
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(exported[item['path']])
    print(json.dumps({'mode': 'apply' if args.apply else 'dry-run', 'positive_control': control_count,
                      'scanned_files': len(authored), 'version': version, 'changes': changes}, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # OS errors may contain attacker-controlled file names. Only our fixed
        # diagnostics are safe to display.
        print(str(error) if isinstance(error, Refusal) else 'export refused: filesystem or local git failure', file=sys.stderr)
        sys.exit(1)
