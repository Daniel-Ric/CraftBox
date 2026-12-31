package serverart

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
)

const host = "cdn.gatherings.franchise.minecraft-services.net"
const prefix = "/server-art"

func valid(p string) bool {
	return strings.HasPrefix(p, "/public/") && path.Clean(p) == p && !strings.ContainsAny(p, "\\%") && strings.Contains(p, "/images/")
}

func Local(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Host != host || !valid(u.Path) {
		return ""
	}
	return prefix + u.EscapedPath()
}

var client = &http.Client{
	Timeout:       10 * time.Second,
	Transport:     &http.Transport{Proxy: http.ProxyFromEnvironment, MaxConnsPerHost: 4, MaxIdleConnsPerHost: 4, IdleConnTimeout: 30 * time.Second},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func Serve(w http.ResponseWriter, r *http.Request) {
	p, ok := strings.CutPrefix(r.URL.Path, prefix)
	if !ok || r.Method != http.MethodGet || !valid(p) {
		http.NotFound(w, r)
		return
	}
	data, kind := fetch(r.Context(), p, client)
	if kind == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Write(data)
}

func fetch(ctx context.Context, p string, c *http.Client) ([]byte, string) {
	u := url.URL{Scheme: "https", Host: host, Path: p}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, ""
	}
	res, err := c.Do(req)
	if err != nil {
		return nil, ""
	}
	defer res.Body.Close()
	const limit = 4 << 20
	if res.StatusCode != http.StatusOK || res.ContentLength > limit {
		return nil, ""
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || len(data) > limit {
		return nil, ""
	}
	switch kind := http.DetectContentType(data); kind {
	case "image/png", "image/jpeg", "image/webp", "image/gif":
		return data, kind
	}
	return nil, ""
}
