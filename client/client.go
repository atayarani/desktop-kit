// Package client configures HTTP clients for local desktop companions.
package client

import (
	"net"
	"net/http"
	"time"
)

// Timeouts sets the limits for a request, a dial, and an idle connection.
// A zero value disables the corresponding limit.
type Timeouts struct {
	Request  time.Duration
	Dial     time.Duration
	IdleConn time.Duration
}

// NewLocal bypasses proxies and returns redirects without following them.
// The caller must supply a loopback URL and verify the companion's identity.
func NewLocal(t Timeouts) *http.Client {
	return &http.Client{
		Timeout: t.Request,
		Transport: &http.Transport{
			// Leave Proxy nil so credentials never pass through an environment proxy.
			DialContext:     (&net.Dialer{Timeout: t.Dial}).DialContext,
			IdleConnTimeout: t.IdleConn,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}
