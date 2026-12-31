# Desktop Kit integration guide

Desktop Kit shares a [local HTTP client](client/client.go) and [companion security helpers](companion/companion.go) between Character Cabinet and Whiskers. Each app keeps its own desktop binary, companion process, credentials, data, and release cycle.

## Release versions

Desktop Kit uses one repository-wide release tag for Go and JavaScript. State in the release notes whether Go code, JavaScript code, or both changed. Each consumer updates its dependency only when it needs the changes. App and extension release versions stay separate from the Desktop Kit tag.

For `v0.3.0`, update the JavaScript copy but keep the Go dependency on `v0.2.0`. The Go code did not change.

For `v0.4.0`, copy `web/tags/tags.mjs` and keep the Go dependency on `v0.2.0`. The Go code did not change.

For `v0.5.0`, copy `web/appearance/ghostty.mjs` and keep the Go dependency on `v0.2.0`. The Go code did not change.

## Module version and packaging

Use Desktop Kit `v0.1.1` or later. This is the first version that includes the [MIT license](LICENSE). Both apps' macOS DMG scripts copy a license file for each compiled dependency, so both reject `v0.1.0`.

Pin the approved release in each app's `go.mod`. Commit the matching checksums in `go.sum`. Keep the Whiskers dependency list in `THIRD_PARTY_NOTICES.md` current.

## Local HTTP client

`client.NewLocal` bypasses proxies and returns the original redirect response without following it. Each app constructs its own `127.0.0.1` URL and checks the companion's identity.

Read these files before editing:

- `../character-cabinet/CONTEXT.md` explains ownership and live-data restrictions.
- `../character-cabinet/internal/libraryclient/client.go` defines `localHTTP`, `Connect`, and the library identity checks.
- `../whiskers/SECURITY.md` explains which operations need credentials.
- `../whiskers/cmd/whiskers-desktop/bookmarks.go` defines `newBookmarkView`, `List`, `validateSnapshot`, and `Move`.

Both apps import `kitclient "github.com/atayarani/desktop-kit/client"`.

Character Cabinet (`internal/libraryclient/client.go`):

```go
localHTTP = kitclient.NewLocal(kitclient.Timeouts{
    Request:  2 * time.Minute,
    Dial:     3 * time.Second,
    IdleConn: 90 * time.Second,
})
```

Whiskers (`cmd/whiskers-desktop/bookmarks.go`, in `newBookmarkView`):

```go
client: kitclient.NewLocal(kitclient.Timeouts{Request: 5 * time.Second}),
```

The shared client uses only the Go standard library. Keep the following differences in the apps:

| Behavior | Character Cabinet | Whiskers |
|---|---|---|
| Request timeout | 2 minutes, with a 3-second dial timeout | 5 seconds |
| Server identity | Checks API version and pins `X-CCM-Library-ID` | Checks the expected vault path in the snapshot |
| Response limits | 16 MiB for JSON, separate limits for assets | 8 MiB for the bookmark snapshot |
| Credentials | Requires a bearer token for library requests | Local reads need no token. Capture and desktop writes use separate tokens. |
| Offline operation | Desktop connects to the running companion | Portable Finder build uses a helper without a listener |

**Acceptance:** Neither client sends a request to a proxy or a redirect target. Both apps still reject the wrong data source. The Whiskers portable build still works without a running service.

For unreleased changes, use a temporary Go workspace with all three modules. Before merging, pin an approved published version in each app. Repeat the tests with `GOWORK=off`. Never commit a local `replace` path or a workspace that requires sibling checkouts.

## Companion helpers

`companion` provides three shared security helpers using only the Go standard library:

- `companion.ListenLoopback(port)` validates ports `0..65535` and binds `tcp4` on `127.0.0.1`.
- `companion.ValidExtensionOrigin(origin)` checks for an exact `chrome-extension://<32 lowercase a-p characters>` origin.
- `companion.ReadPrivateFile(path, maxBytes)` reads a non-symlink regular file with `mode & 0077 == 0` and an `os.SameFile` check up to `maxBytes`. It preserves `os.ErrNotExist` for missing files.

Integration call sites (Desktop Kit `v0.2.0` or later):

- Character Cabinet: `cmd/ccm-companion/main.go` (`ListenLoopback`, `ValidExtensionOrigin`, `ReadPrivateFile(path, 128)`), `cmd/ccm-companion/backup.go` (`ListenLoopback` after keeping the `port < 1` check), and `cmd/cabinet-desktop/main.go` (`ReadPrivateFile(path, 128)`).
- Whiskers: `cmd/whiskers-companion/main.go` (`ListenLoopback`, `ValidExtensionOrigin`) and `cmd/whiskers-companion/token.go` (`ReadPrivateFile(path, 65)` after keeping the absolute-path and env checks).

Keep token formats, token generation, allowed routes, CORS headers, timeouts, and access rules separate in each app.

## Ghostty themes

[ghostty.mjs](web/appearance/ghostty.mjs) owns color parsing, validation, luminance, contrast, appearance state, and the shared appearance controller. Each consumer supplies its controls, storage adapter, CSS, and default themes.

| Consumer | Pinned copy | Local UI |
|---|---|---|
| Character Cabinet desktop | `cmd/cabinet-desktop/web/ghostty.mjs` | `web/appearance.js` in the desktop command |
| Character Cabinet extension | `extension/ghostty.js` | `extension/theme.js` and `extension/ui.js` |
| Whiskers desktop and popup | `extension/palette.mjs` | `extension/ghostty.mjs` |
| YouTube Playlist Tools desktop | `cmd/playlist-desktop/web/ghostty.mjs` | `cmd/playlist-desktop/web/appearance.js` |
| YouTube Playlist Tools extension | `extension/palette.mjs` | `extension/ghostty.mjs` |

Each repository commits an identical copy of the module, including its MIT notice. Whiskers embeds both modules in Go and includes both in its extension build. No build reads a sibling checkout or downloads JavaScript.

To update a copy, use the source from the tagged Desktop Kit commit. Record the release tag and the commit ID beside the import. Compare the copy with the original using `cmp`. The Go dependency and the JavaScript copy can use different Desktop Kit tags.

`parseGhosttyTheme(text, defaults)` returns the full palette. An app can supply `dark` and `light` defaults for `danger`, `success`, and `warning`. The parser prefers readable ANSI colors and otherwise uses a readable default or the foreground. `restoreGhosttyColors(colors, roles)` validates the app's saved fields and repairs low contrast without rewriting storage. Each role list includes foreground, background, accent, accent text and both selection colors.

## Tag helpers

[tags.mjs](web/tags/tags.mjs) owns tag key normalization (`tagKey`), sorting (`sortTags`), filter state (`createTagFilterState`), and DOM controllers (`mountTagFilter`, `mountTagList`, `mountTagManager`). Each app keeps its own storage backend, tag rules, RPC calls, bulk selection, preview formatting, and single-app math (such as Character Cabinet's `related` and `similar` scoring and Whiskers' tag cloud).

| Consumer | Pinned copy | Local UI |
|---|---|---|
| Character Cabinet desktop | `cmd/cabinet-desktop/web/tags.js` | `cmd/cabinet-desktop/web/tagsearch.js` |
| Character Cabinet extension | `extension/tags.js` | `extension/tagsearch.js` (identical copy) |
| Whiskers desktop | `cmd/whiskers-desktop/web/static/tags.mjs` | `tag-manager.mjs` and `app.js` under `cmd/whiskers-desktop/web/static/` |
| YouTube Playlist Tools desktop | `cmd/playlist-desktop/web/tags.mjs` | `cmd/playlist-desktop/web/app.js` |

Record `// Desktop Kit v0.4.0 (<commit>) · web/tags/tags.mjs` beside each local `import`. Compare every copy with `cmp`.

## Extraction candidates

These candidates are not planned work. Extract one behavior at a time when both apps need the same change. Paths below start at the named app's root.

| Directory | Compare | What to share or preserve |
|---|---|---|
| `desktop/` | `cmd/cabinet-desktop/main.go` against `cmd/whiskers-desktop/main.go` | Compare Wails asset serving and macOS window behavior. Keep services, file pickers, and launch modes in each app. |
| `web/styles/` | Cabinet `web/theme.css` against Whiskers `web/static/style.css` under each desktop command | Agree on common CSS variable names before sharing rules. Preserve each app's default palette and visible keyboard focus. |
| `web/components/` | Cabinet `web/manager.js` against Whiskers `web/static/app.js` under each desktop command | Compare search and sort controls. Keep card pagination, bookmark filters, and collection state local. |
| `extension/` | `../character-cabinet-extension/extension/client.js` against Whiskers `extension/popup.js` | Compare fetch options and error handling. Keep credentials, pairing checks, and browser permissions separate. |
| `scripts/` | Cabinet `Makefile` and `scripts/{build-desktop,build-dmg}.sh` against Whiskers `scripts/{build-app,build-dmg,package-desktop}.sh` | Compare DMG license collection, `Info.plist` checks, ad-hoc signing, and `hdiutil` verification. Keep Cabinet's icon build and `update-desktop` flow separate from Whiskers' portable notices and launch helpers. Test only in temporary directories. |

Keep generated Wails bindings in the app that owns them.

Do not move SQLite, card imports, artwork, lorebooks, Markdown vault access, or bookmark management into Desktop Kit. Never share tokens between apps.

## Verification

Run these commands from `desktop-kit/` on macOS with the Go, Node.js, and Wails prerequisites for both apps.

```sh
go test -race ./...
(cd ../character-cabinet && mise exec -- make check)
(cd ../whiskers && go mod verify && go test -race ./...)
```

`make check` forces `GOWORK=off` and runs Character Cabinet's Go, desktop Node.js, and updater checks. For unreleased Go workspace tests in Character Cabinet, run `mise exec -- go test -race -tags desktop ./...` directly instead.

For dependency or packaging changes, build both DMGs with `GOWORK=off` and verify that each bundle contains `Contents/Resources/licenses/github.com/atayarani/desktop-kit/LICENSE`. Character Cabinet's `mise exec -- make ci` runs `make check` and writes `dist/Character-Cabinet-0.0.0-macos-<arch>.dmg`. Whiskers' `sh scripts/build-dmg.sh <new-output-directory>` writes into a new temporary directory.

For theme or extension changes, run the relevant checks. The Cabinet extension check requires Node.js 26 or later.

```sh
node --test web/appearance/ghostty.test.mjs web/tags/tags.test.mjs
(cd ../character-cabinet-extension && node check.mjs)
(cd ../whiskers && node --test tests/*.test.cjs cmd/whiskers-desktop/web/static/*.test.mjs)
(cd ../youtube-playlist-tools && mise exec -- make test && GOWORK=off mise exec -- go mod verify)
```

Use disposable libraries, test vaults, and synthetic credentials. Do not restart installed services, replace installed apps, access live data, or change browser profiles without approval.

Record the files changed in each repository, the test results, and any checks you could not run. Distinguish local workspace results from independent builds.
