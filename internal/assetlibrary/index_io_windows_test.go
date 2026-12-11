package assetlibrary

import (
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestReplaceIndexWhileAnotherWindowReads(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "index.json")
	if err := os.WriteFile(path, []byte(`[{"id":"old"}]`), 0600); err != nil {
		t.Fatal(err)
	}
	reader, err := openIndex(path)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	library := New(root)
	if err := library.save([]Item{{ID: "new"}}); err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(reader)
	if err != nil || string(data) != `[{"id":"old"}]` {
		t.Fatalf("open reader lost its original index: %q, %v", data, err)
	}
	items, err := library.rawItems()
	if err != nil || len(items) != 1 || items[0].ID != "new" {
		t.Fatalf("new reader did not see the replacement: %v, %v", items, err)
	}
}
