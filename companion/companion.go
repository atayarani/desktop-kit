// Package companion provides shared security helpers for local desktop companions.
package companion

import (
	"errors"
	"io"
	"math"
	"net"
	"os"
	"strconv"
	"strings"
)

const chromeExtensionPrefix = "chrome-extension://"

var (
	// ErrInvalidPort reports a port outside the valid TCP range 0..65535.
	ErrInvalidPort = errors.New("companion: port must be between 0 and 65535")

	// ErrNotPrivateFile reports a file that is not a regular file readable only
	// by its owner (mode & 0077 == 0), or that changed while being opened.
	ErrNotPrivateFile = errors.New("companion: file must be a private regular file")

	// ErrFileTooLarge reports a private file larger than the caller's byte limit.
	ErrFileTooLarge = errors.New("companion: private file exceeds size limit")
)

// ListenLoopback binds a TCP listener on numeric IPv4 loopback (127.0.0.1).
// Pass port 0 to let the operating system choose an available port.
func ListenLoopback(port int) (net.Listener, error) {
	if port < 0 || port > 65535 {
		return nil, ErrInvalidPort
	}
	return net.Listen("tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
}

// ValidExtensionOrigin reports whether origin is an exact Chrome extension
// origin (chrome-extension://<32 lowercase a-p characters>) with no path,
// query, port, or trailing slash.
func ValidExtensionOrigin(origin string) bool {
	id, ok := strings.CutPrefix(origin, chromeExtensionPrefix)
	if !ok || len(id) != 32 {
		return false
	}
	for i := range len(id) {
		if id[i] < 'a' || id[i] > 'p' {
			return false
		}
	}
	return true
}

// ReadPrivateFile reads a regular file that has no group or other permission
// bits set (mode & 0077 == 0) and is at most maxBytes bytes long.
// It rejects symlinks, directories, special files, and files swapped during open.
// Missing-file errors from os.Lstat or os.Open are returned unchanged so callers
// can inspect them with errors.Is(err, os.ErrNotExist).
func ReadPrivateFile(path string, maxBytes int64) ([]byte, error) {
	if maxBytes <= 0 {
		return nil, errors.New("companion: size limit must be positive")
	}
	entry, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !isPrivateRegular(entry) {
		return nil, ErrNotPrivateFile
	}
	if entry.Size() > maxBytes {
		return nil, ErrFileTooLarge
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if !os.SameFile(entry, info) || !isPrivateRegular(info) {
		return nil, ErrNotPrivateFile
	}
	if info.Size() > maxBytes {
		return nil, ErrFileTooLarge
	}
	limit := maxBytes
	if limit < math.MaxInt64 {
		limit++
	}
	data, err := io.ReadAll(io.LimitReader(file, limit))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, ErrFileTooLarge
	}
	return data, nil
}

func isPrivateRegular(info os.FileInfo) bool {
	return info.Mode().IsRegular() && info.Mode().Perm()&0077 == 0
}
