# Desktop Kit

Desktop Kit is a Go library for desktop apps that connect to a local companion process. Its [HTTP client](client/client.go) bypasses proxies and returns redirect responses without contacting the redirect target.

The library requires Go 1.26 or later. It uses only the Go standard library.

## Usage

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

## Tests

Run the [client tests](client/client_test.go) from the repository root:

```sh
go test -race ./...
```

The tests use temporary HTTP servers. Neither Character Cabinet nor Whiskers needs to run.

[CI](.github/workflows/ci.yml) runs `go vet` and the race tests on pushes and pull requests.

## Releases

1. Open **Actions → Release → Run workflow** on GitHub.
2. Select `main`.
3. Enter a new version, for example `v0.1.0`.
4. Select **Approve publishing this version from main**.
5. Click **Run workflow**.

The [release workflow](.github/workflows/release.yml) runs CI again before it tags the tested commit and creates a GitHub Release. Without approval, it runs only the checks. For separate reviewer approval, configure required reviewers on the `release` environment.

The current Go module path supports stable tags of the form `v0.MINOR.PATCH` or `v1.MINOR.PATCH`. The workflow never replaces an existing tag.

## Integration

See the [implementation handoff](HANDOFF.md) for the Character Cabinet and Whiskers integration steps, release requirements, and planned work.

## License

Desktop Kit uses the [MIT License](LICENSE).
