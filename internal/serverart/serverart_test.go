package serverart

import (
	"net/http/httptest"
	"testing"
)

func TestPublicServerArtworkOnly(t *testing.T) {
	for _, raw := range []string{"http://" + host + "/public/a/images/x", "https://other.example/public/a/images/x", "https://" + host + "/public/a/images/%2e%2e/x", "https://" + host + "/private/a/images/x"} {
		if Local(raw) != "" {
			t.Errorf("accepted %q", raw)
		}
	}
	if Local("https://"+host+"/public/a/images/Test%20Image.png") != "/server-art/public/a/images/Test%20Image.png" {
		t.Fatal("escaped image name lost")
	}
	w := httptest.NewRecorder()
	Serve(w, httptest.NewRequest("GET", "/server-art/public/../images/test.png", nil))
	if w.Code != 404 {
		t.Fatal(w.Code)
	}
}
