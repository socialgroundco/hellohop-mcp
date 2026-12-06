# Export the MCP mirror

The canonical source is the main repository's `mcp/` directory. Make changes
there and export them to a separate local clone of the public repository.
Python 3 and Git are the only export dependencies.

From the main repository root:

```sh
python3 mcp/scripts/export-mirror.py --mirror /path/to/local-mirror
```

The default is a read-only JSON diff: added, modified and deleted file names,
line counts and destination SHA-256 hashes. It never prints file contents.
`--dry-run` is an explicit spelling of the same behavior. Review that output
before using `--apply` to update a clean local clone. No mode commits, pushes,
or publishes anything. Build, tests, review and release are separate steps.

The exporter scans every authored source file and file name, including hidden
files, scripts, workflows, lockfiles and tests. Any secret/key shape, private
implementation path, infrastructure host or removed brand name refuses the
export before any destination write. Every run first verifies 36 synthetic
positive controls through the same scanner and refusal boundary. Diagnostics
contain rule IDs only. Universal loopback addresses and documented client
configuration locations are public API examples, not private infrastructure.

The version gate requires equality across `package.json`, both lockfile
versions, `src/brand.ts`, `server.json` and the matching npm entry inside
`server.json`. The entire registry manifest is exported; changing a version
in only one place refuses the export. It does not query or update the registry.

Generated `node_modules/`, `dist/`, Python caches and Git metadata are excluded.
Symlinks refuse the export. The only authored omissions are
`test/plugin-bundle.test.ts` and `test/install-snippets.test.ts`, which exercise
other packages in the main repository. They still run in the main MCP suite.
All standalone tests and the release workflow are exported from this directory.
The nested workflow is inert in the main repository and becomes the public
clone's workflow when exported.

`--apply` requires a clean clone with the expected public repository origin and
no generated directories. It syncs the complete authored tree, including
removals, after all scans and version checks succeed. `--source` is available
for isolated verification fixtures; normal exports use the canonical directory
containing this script. Keep the local clone separate from the source tree.
