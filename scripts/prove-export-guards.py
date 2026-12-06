#!/usr/bin/env python3
"""Prove named export tests detect disabled guards; always restore the exporter."""
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / 'scripts/export-mirror.py'


def prove(before, after, test_name, assertion_line='expect(rejected.status).toBe(1);'):
    original = SCRIPT.read_text()
    assert original.count(before) == 1, 'injection anchor must occur exactly once'
    mutated = original.replace(before, after)
    assert mutated != original, 'injection must change the exporter'
    try:
        SCRIPT.write_text(mutated)
        assert SCRIPT.read_text() == mutated, 'injection must be applied on disk'
        command = ['node', str(ROOT / 'node_modules/vitest/vitest.mjs'), 'run',
                   'test/export.test.ts', '--maxWorkers=2', '-t', re.escape(test_name), '--no-color']
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=120)
        output = result.stdout + result.stderr
        assert result.returncode == 1, 'disabled guard must make the named test RED'
        assert 'FAIL  test/export.test.ts > ' + test_name in output, 'named assertion must fail'
        assert 'AssertionError: expected +0 to be 1' in output, 'must fail because export was accepted'
        assert assertion_line in output, 'must fail on the rejection assertion line'
        print('STASHED + APPLIED + RED at assertion: ' + test_name)
    finally:
        SCRIPT.write_text(original)
        assert SCRIPT.read_text() == original, 'exporter must be restored'
        print('RESTORED: exporter bytes match stash')


if __name__ == '__main__':
    prove('normalized = normalized_bytes(data)', 'normalized = data',
          'refuses Unicode-obfuscated banned names: zero-width')
    prove('    require_newer_version(version, previous)\n', '    # version check disabled\n',
          'requires a strictly newer export version: equal',
          'expect(result.status).toBe(accepted ? 0 : 1);')
    for codepoint in ('034F', 'FE0F', '180B'):
        prove("text = DEFAULT_IGNORABLE.sub('', text)", 'text = text',
              'refuses default-ignorable banned names: U+' + codepoint)
    prove('def require_newer_version(version, previous):\n',
          'def require_newer_version(version, previous):\n    if not previous:\n        return\n',
          'refuses invalid bootstrap export version: 00.4.3')
