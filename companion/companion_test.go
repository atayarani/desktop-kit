package companion_test

import (
	"bytes"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atayarani/desktop-kit/companion"
)

func TestListenLoopback(t *testing.T) {
	for _, port := range []int{-1, 65536} {
		ln, err := companion.ListenLoopback(port)
		if ln != nil {
			ln.Close()
		}
		if !errors.Is(err, companion.ErrInvalidPort) {
			t.Fatalf("ListenLoopback(%d) error = %v, want ErrInvalidPort", port, err)
		}
	}

	ln, err := companion.ListenLoopback(0)
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()

	addr, ok := ln.Addr().(*net.TCPAddr)
	if !ok {
		t.Fatalf("listener addr = %T, want *net.TCPAddr", ln.Addr())
	}
	if addr.IP.To4() == nil || !addr.IP.Equal(net.IPv4(127, 0, 0, 1)) || addr.Port <= 0 {
		t.Fatalf("unexpected loopback address: %v", addr)
	}

	// Binding the same port again must fail.
	if dup, err := companion.ListenLoopback(addr.Port); err == nil {
		dup.Close()
		t.Fatalf("ListenLoopback(%d) succeeded while port was already bound", addr.Port)
	}
}

func TestValidExtensionOrigin(t *testing.T) {
	valid := "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
	for _, tc := range []struct {
		name   string
		origin string
		want   bool
	}{
		{"valid mixed a-p", valid, true},
		{"valid all a", "chrome-extension://" + strings.Repeat("a", 32), true},
		{"valid all p", "chrome-extension://" + strings.Repeat("p", 32), true},
		{"empty", "", false},
		{"missing id", "chrome-extension://", false},
		{"too short", "chrome-extension://" + strings.Repeat("a", 31), false},
		{"too long", "chrome-extension://" + strings.Repeat("a", 33), false},
		{"trailing slash", valid + "/", false},
		{"path", valid + "/popup.html", false},
		{"query", valid + "?a=1", false},
		{"fragment", valid + "#top", false},
		{"port", valid + ":80", false},
		{"uppercase", "chrome-extension://" + strings.Repeat("A", 32), false},
		{"letter q", "chrome-extension://q" + strings.Repeat("a", 31), false},
		{"digit", "chrome-extension://0" + strings.Repeat("a", 31), false},
		{"wrong scheme", "https://example.com", false},
		{"moz extension", "moz-extension://" + strings.Repeat("a", 32), false},
		{"uppercase scheme", "CHROME-EXTENSION://" + strings.Repeat("a", 32), false},
		{"leading space", " " + valid, false},
		{"trailing newline", valid + "\n", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := companion.ValidExtensionOrigin(tc.origin); got != tc.want {
				t.Fatalf("ValidExtensionOrigin(%q) = %v, want %v", tc.origin, got, tc.want)
			}
		})
	}
}

func TestReadPrivateFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "token")
	want := []byte("secret-token\n")
	if err := os.WriteFile(path, want, 0600); err != nil {
		t.Fatal(err)
	}

	got, err := companion.ReadPrivateFile(path, int64(len(want)))
	if err != nil || !bytes.Equal(got, want) {
		t.Fatalf("ReadPrivateFile(exact limit) = %q, %v; want %q", got, err, want)
	}

	if err := os.Chmod(path, 0400); err != nil {
		t.Fatal(err)
	}
	got, err = companion.ReadPrivateFile(path, 128)
	if err != nil || !bytes.Equal(got, want) {
		t.Fatalf("ReadPrivateFile(0400) = %q, %v; want %q", got, err, want)
	}
	if err := os.Chmod(path, 0600); err != nil {
		t.Fatal(err)
	}

	empty := filepath.Join(dir, "empty")
	if err := os.WriteFile(empty, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if got, err := companion.ReadPrivateFile(empty, 16); err != nil || len(got) != 0 {
		t.Fatalf("ReadPrivateFile(empty) = %q, %v; want empty", got, err)
	}

	if _, err := companion.ReadPrivateFile(path, 0); err == nil {
		t.Fatal("accepted non-positive size limit")
	}
	if _, err := companion.ReadPrivateFile(path, int64(len(want)-1)); !errors.Is(err, companion.ErrFileTooLarge) {
		t.Fatalf("oversized file error = %v, want ErrFileTooLarge", err)
	}

	missing := filepath.Join(dir, "missing")
	if _, err := companion.ReadPrivateFile(missing, 128); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("missing file error = %v, want os.ErrNotExist", err)
	}

	link := filepath.Join(dir, "link")
	if err := os.Symlink(path, link); err != nil {
		t.Fatal(err)
	}
	if _, err := companion.ReadPrivateFile(link, 128); !errors.Is(err, companion.ErrNotPrivateFile) {
		t.Fatalf("symlink error = %v, want ErrNotPrivateFile", err)
	}

	dangling := filepath.Join(dir, "dangling")
	if err := os.Symlink(missing, dangling); err != nil {
		t.Fatal(err)
	}
	if _, err := companion.ReadPrivateFile(dangling, 128); !errors.Is(err, companion.ErrNotPrivateFile) || errors.Is(err, os.ErrNotExist) {
		t.Fatalf("dangling symlink error = %v, want ErrNotPrivateFile (not ErrNotExist)", err)
	}

	subdir := filepath.Join(dir, "subdir")
	if err := os.Mkdir(subdir, 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := companion.ReadPrivateFile(subdir, 128); !errors.Is(err, companion.ErrNotPrivateFile) {
		t.Fatalf("directory error = %v, want ErrNotPrivateFile", err)
	}

	for _, mode := range []os.FileMode{0640, 0620, 0604, 0644} {
		if err := os.Chmod(path, mode); err != nil {
			t.Fatal(err)
		}
		if _, err := companion.ReadPrivateFile(path, 128); !errors.Is(err, companion.ErrNotPrivateFile) {
			t.Fatalf("mode %04o error = %v, want ErrNotPrivateFile", mode, err)
		}
	}
}
