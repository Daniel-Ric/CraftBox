package bedrocklab

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestSampleDiff(t *testing.T) {
	s := Samples{Dir: t.TempDir()}
	a, b := strings.Repeat("a", 40), strings.Repeat("b", 40)
	for _, sha := range []string{a, b} {
		var buf bytes.Buffer
		z := zip.NewWriter(&buf)
		files := map[string]string{"same": "unchanged", "metadata/vanilladata_modules/mojang-items.json": `{"data_items":[{"name":"` + sha + `"}]}`, "file.json": `{"a":1}`, "old": "x"}
		if sha == b {
			delete(files, "old")
			files["new"] = "y"
			files["file.json"] = `{ "a": 1 }`
		}
		for p, v := range files {
			w, e := z.Create("samples-" + sha + "/" + p)
			if e != nil {
				t.Fatal(e)
			}
			w.Write([]byte(v))
		}
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(s.Dir, sha+".zip"), buf.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	ctx := context.Background()
	d, e := s.Compare(ctx, a, b)
	if e != nil || len(d.Files) != 4 || d.Files[0].Status != "reformatted" || len(d.Registries) != 1 || d.Registries[0].Added[0] != b || d.Registries[0].Removed[0] != a {
		t.Fatal(d, e)
	}
	var raw bytes.Buffer
	if err := s.SaveFile(ctx, b, "new", &raw); err != nil || raw.String() != "y" {
		t.Fatal(raw.String(), err)
	}
	p, e := s.Preview(ctx, b, "file.json")
	if e != nil || p.Original == "" || p.Canonical == "" {
		t.Fatal(p, e)
	}
	for scope, count := range map[string]int{"all": 2, "added": 1, "changed": 1} {
		var out bytes.Buffer
		if e := s.Export(ctx, a, b, scope, &out); e != nil {
			t.Fatal(e)
		}
		z, e := zip.NewReader(bytes.NewReader(out.Bytes()), int64(out.Len()))
		if e != nil || len(z.File) != count {
			t.Fatal(scope, e)
		}
	}
}
func TestSampleArchives(t *testing.T) {
	paths := filepath.SplitList(os.Getenv("CRAFTBOX_SAMPLE_ARCHIVES"))
	if len(paths) != 2 {
		t.Skip("set CRAFTBOX_SAMPLE_ARCHIVES to two local ZIP paths")
	}
	a, e := zip.OpenReader(paths[0])
	if e != nil {
		t.Fatal(e)
	}
	defer a.Close()
	b, e := zip.OpenReader(paths[1])
	if e != nil {
		t.Fatal(e)
	}
	defer b.Close()
	d, e := sampleReport(context.Background(), indexSamples(&a.Reader), indexSamples(&b.Reader))
	if e != nil || len(d.Files) == 0 {
		t.Fatal(e)
	}
	counts := map[string]int{}
	for _, f := range d.Files {
		counts[f.Status]++
	}
	if path := os.Getenv("CRAFTBOX_SAMPLE_REFERENCE"); path != "" {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		var ref struct {
			Added, Removed       []string
			Changed, Reformatted []SampleChange
			Truncated            bool
		}
		if err = json.Unmarshal(data, &ref); err != nil || ref.Truncated {
			t.Fatal("incomplete reference", err)
		}
		want := map[string]string{}
		for _, p := range ref.Added {
			want[p] = "added"
		}
		for _, p := range ref.Removed {
			want[p] = "removed"
		}
		for _, f := range ref.Changed {
			want[f.Path] = "changed"
		}
		for _, f := range ref.Reformatted {
			want[f.Path] = "reformatted"
		}
		for _, f := range d.Files {
			if want[f.Path] != f.Status {
				t.Fatalf("%s: got %s, expected %s", f.Path, f.Status, want[f.Path])
			}
			delete(want, f.Path)
		}
		if len(want) != 0 {
			t.Fatal("missing", len(want))
		}
	}
	if prefix := os.Getenv("CRAFTBOX_SAMPLE_REGISTRIES"); prefix != "" {
		if len(d.Missing) > 0 {
			t.Fatal("missing registries", d.Missing)
		}
		got := map[string]RegistryDelta{}
		for _, r := range d.Registries {
			got[r.Kind] = r
		}
		for _, kind := range strings.Fields(sampleRegistries) {
			data, err := os.ReadFile(prefix + strings.ReplaceAll(kind, "-", "_") + ".json")
			if err != nil {
				t.Fatal(err)
			}
			var ref RegistryDelta
			if err = json.Unmarshal(data, &ref); err != nil {
				t.Fatal(err)
			}
			slices.Sort(ref.Added)
			slices.Sort(ref.Removed)
			if !slices.Equal(ref.Added, got[kind].Added) || !slices.Equal(ref.Removed, got[kind].Removed) {
				t.Errorf("%s: got %v, want %v", kind, got[kind], ref)
			}
		}
	}
	t.Log(counts, "registry changes", len(d.Registries), "missing", d.Missing)
}
