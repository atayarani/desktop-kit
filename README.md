# Desktop Kit

Desktop Kit is a Go library for desktop apps that connect to a local companion process. Its [HTTP client](client/client.go) bypasses proxies and returns redirect responses without contacting the redirect target. Its [companion package](companion/companion.go) provides numeric loopback binding, exact Chrome extension origin validation, and private file reads.

The Go packages require Go 1.26 or later and use only the standard library. The [Ghostty theme parser](web/appearance/ghostty.mjs) and [shared tag helpers](web/tags/tags.mjs) run independently in JavaScript.

## Usage

### Local HTTP client

```go
package desktop

import (
	"time"

	"github.com/atayarani/desktop-kit/client"
)

var companion = client.NewLocal(client.Timeouts{
	Request: 5 * time.Second,
})
```

`NewLocal` returns a reusable `*http.Client`. The example limits the entire request to five seconds, including the response body. Set `Dial` and `IdleConn` for separate connection limits. A zero value disables the corresponding limit.

**The client does not restrict the destination.** Your app must supply a loopback URL such as `http://127.0.0.1:8080`. Your app also handles credentials, companion identity checks, and response size limits.

### Companion helpers

```go
package main

import "github.com/atayarani/desktop-kit/companion"

func start(port int, origin, tokenPath string) error {
	if origin != "" && !companion.ValidExtensionOrigin(origin) {
		// Reject origins that are not an exact chrome-extension://<32 a-p chars>.
	}
	ln, err := companion.ListenLoopback(port)
	if err != nil {
		return err
	}
	defer ln.Close()
	tokenBytes, err := companion.ReadPrivateFile(tokenPath, 128)
	// Validate the token format and serve on ln.
	_, _ = tokenBytes, err
	return nil
}
```

`ListenLoopback` binds numeric IPv4 `127.0.0.1` for ports `0..65535`. `ValidExtensionOrigin` checks for an exact `chrome-extension://<32 lowercase a-p characters>` origin without a path or trailing slash. `ReadPrivateFile` reads a regular file with `mode & 0077 == 0` up to a byte limit and rejects symlinks, special files, and files swapped during open.

**Each app keeps its own token format, routes, CORS policy, and timeouts.**

### Ghostty themes

```js
import { parseGhosttyTheme } from './web/appearance/ghostty.mjs';

const colors = parseGhosttyTheme('background = 111111\nforeground = 222222');
// colors.foreground is '#ffffff' because the supplied text has insufficient contrast.
```

The parser reads colors only. It never opens included files. It selects text colors with at least 4.5:1 contrast against their corresponding palette backgrounds. The appearance controller supports multiple saved themes, migration, and theme controls. Each app keeps its own CSS, storage adapter, and palette defaults.

### Tag helpers

```js
import { createTagFilterState, sortTags, tagKey } from './web/tags/tags.mjs';

const filters = createTagFilterState();
filters.add('Go', 'include');
filters.applyChange('rename', 'go', 'Golang');
```

[tags.mjs](web/tags/tags.mjs) provides `tagKey`, `sortTags`, `createTagFilterState`, `mountTagFilter`, `mountTagList`, and `mountTagManager` without external dependencies. It never uses `.innerHTML`, `eval`, or `new Function`. Each app keeps its own storage backend, tag naming rules, preview diffs, and RPC calls.

## Tests

Run the Go and JavaScript tests from the repository root:

```sh
go test -race ./...
node --test web/appearance/ghostty.test.mjs web/tags/tags.test.mjs
```

The tests use temporary HTTP servers and temporary files. Neither Character Cabinet nor Whiskers needs to run.

[CI](.github/workflows/ci.yml) runs `go vet`, the race tests, and the parser tests on pushes and pull requests.

## Releases

1. Open **Actions → Release → Run workflow** on GitHub.
2. Select `main`.
3. Enter a new version, for example `v0.1.0`.
4. Select **Approve publishing this version from main**.
5. Click **Run workflow**.

The [release workflow](.github/workflows/release.yml) runs CI again before it tags the tested commit and creates a GitHub Release. Without approval, it runs only the checks. For separate reviewer approval, configure required reviewers on the `release` environment.

The current Go module path supports stable tags of the form `v0.MINOR.PATCH` or `v1.MINOR.PATCH`. The workflow never replaces an existing tag.

## Integration

See the [integration guide](INTEGRATION.md) for the Character Cabinet and Whiskers integration steps, release requirements, and extraction candidates.

## License

Desktop Kit uses the [MIT License](LICENSE).
