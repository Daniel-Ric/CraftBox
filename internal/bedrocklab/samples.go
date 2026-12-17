package bedrocklab

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

type SampleVersion struct {
	Name string `json:"name"`
	SHA  string `json:"sha"`
}
type SampleChange struct {
	Path   string `json:"path"`
	Status string `json:"status"`
}
type RegistryDelta struct {
	Kind    string   `json:"kind"`
	Added   []string `json:"added"`
	Removed []string `json:"removed"`
}
type SampleReport struct {
	Files      []SampleChange  `json:"files"`
	Registries []RegistryDelta `json:"registries"`
	Missing    []string        `json:"missing"`
}

var sampleSHA = regexp.MustCompile("^[0-9a-f]{40}$")
var sampleTag = regexp.MustCompile("^v[0-9]+([.][0-9]+)+(-preview)?$")

func fetchSamples(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		resp.Body.Close()
		return nil, fmt.Errorf("Mojang bedrock-samples on GitHub: %s", resp.Status)
	}
	return resp.Body, nil
}

func SampleVersions(ctx context.Context) ([]SampleVersion, error) {
	var versions []SampleVersion
	for page := 1; page <= 20; page++ {
		body, err := fetchSamples(ctx, fmt.Sprintf("https://api.github.com/repos/Mojang/bedrock-samples/tags?per_page=100&page=%d", page))
		if err != nil {
			return nil, err
		}
		var tags []struct {
			Name   string
			Commit struct{ SHA string }
		}
		err = json.NewDecoder(io.LimitReader(body, 2<<20)).Decode(&tags)
		body.Close()
		if err != nil {
			return nil, err
		}
		for _, t := range tags {
			if sampleTag.MatchString(t.Name) && sampleSHA.MatchString(t.Commit.SHA) {
				versions = append(versions, SampleVersion{t.Name, t.Commit.SHA})
			}
		}
		if len(tags) < 100 {
			break
		}
	}
	return versions, nil
}

type Samples struct{ Dir string }
type sampleIndex map[string]*zip.File

func (s Samples) open(ctx context.Context, sha string, download bool) (*zip.ReadCloser, error) {
	if !sampleSHA.MatchString(sha) {
		return nil, fmt.Errorf("invalid sample revision")
	}
	name := filepath.Join(s.Dir, sha+".zip")
	if z, err := zip.OpenReader(name); err == nil || !download {
		return z, err
	}
	if err := os.MkdirAll(s.Dir, 0700); err != nil {
		return nil, err
	}
	body, err := fetchSamples(ctx, "https://codeload.github.com/Mojang/bedrock-samples/zip/"+sha)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	tmp, err := os.CreateTemp(s.Dir, "samples-*")
	if err != nil {
		return nil, err
	}
	defer os.Remove(tmp.Name())
	n, err := io.Copy(tmp, io.LimitReader(body, 512<<20))
	closeErr := tmp.Close()
	if err != nil {
		return nil, err
	}
	if closeErr != nil {
		return nil, closeErr
	}
	if n >= 512<<20 {
		return nil, fmt.Errorf("sample archive exceeds 512 MiB")
	}
	z, err := zip.OpenReader(tmp.Name())
	if err != nil {
		return nil, err
	}
	z.Close()
	if err = os.Rename(tmp.Name(), name); err != nil {
		return nil, err
	}
	return zip.OpenReader(name)
}

func indexSamples(z *zip.Reader) sampleIndex {
	out := sampleIndex{}
	for _, f := range z.File {
		_, p, ok := strings.Cut(f.Name, "/")
		if ok && fs.ValidPath(p) && p != "." && !strings.ContainsAny(p, "\\:") && f.Mode().IsRegular() {
			out[p] = f
		}
	}
	return out
}
func sampleBytes(f *zip.File, limit int64) ([]byte, error) {
	if f.UncompressedSize64 > uint64(limit) {
		return nil, fmt.Errorf("%s exceeds size limit", f.Name)
	}
	r, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(io.LimitReader(r, limit+1))
}

func sampleChanges(ctx context.Context, a, b sampleIndex) ([]SampleChange, error) {
	files := []SampleChange{}
	for p, f := range a {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		g := b[p]
		status := "removed"
		if g != nil {
			if f.CRC32 == g.CRC32 && f.UncompressedSize64 == g.UncompressedSize64 {
				continue
			}
			status = "changed"
			if strings.HasSuffix(p, ".json") && f.UncompressedSize64 <= 8<<20 && g.UncompressedSize64 <= 8<<20 {
				left, err := sampleBytes(f, 8<<20)
				if err != nil {
					return nil, err
				}
				right, err := sampleBytes(g, 8<<20)
				if err != nil {
					return nil, err
				}
				x, e := canonicalJSON(left)
				y, d := canonicalJSON(right)
				if e == nil && d == nil && bytes.Equal(x, y) {
					status = "reformatted"
				}
			}
		}
		files = append(files, SampleChange{p, status})
	}
	for p := range b {
		if a[p] == nil {
			files = append(files, SampleChange{p, "added"})
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].Path < files[j].Path })
	return files, nil
}

func registryIDs(index sampleIndex, kind string) map[string]bool {
	ids := map[string]bool{}
	if kind == "particles" {
		for p, f := range index {
			if !strings.HasPrefix(p, "resource_pack/particles/") || !strings.HasSuffix(p, ".json") {
				continue
			}
			data, err := sampleBytes(f, 4<<20)
			if err != nil {
				return nil
			}
			var particle struct {
				Effect struct{ Description struct{ Identifier string } } `json:"particle_effect"`
			}
			if json.Unmarshal(data, &particle) != nil {
				clean, err := canonicalJSON(data)
				if err != nil || json.Unmarshal(clean, &particle) != nil {
					return nil
				}
			}
			if id := particle.Effect.Description.Identifier; id != "" {
				ids[id] = true
			}
		}
		if len(ids) == 0 {
			return nil
		}
	} else {
		f := index["metadata/vanilladata_modules/mojang-"+kind+".json"]
		if f == nil {
			return nil
		}
		data, err := sampleBytes(f, 16<<20)
		var doc struct {
			Items []struct{ Name string } `json:"data_items"`
		}
		if err != nil || json.Unmarshal(data, &doc) != nil || doc.Items == nil {
			return nil
		}
		for _, item := range doc.Items {
			if item.Name != "" {
				ids[item.Name] = true
			}
		}
	}
	return ids
}

const sampleRegistries = "blocks items entities particles effects enchantments biomes features dimensions camera-presets cooldown-category potion-effects potion-types"

func sampleReport(ctx context.Context, a, b sampleIndex) (SampleReport, error) {
	report := SampleReport{Registries: []RegistryDelta{}, Missing: []string{}}
	files, err := sampleChanges(ctx, a, b)
	if err != nil {
		return report, err
	}
	report.Files = files
	for _, kind := range strings.Fields(sampleRegistries) {
		left, right := registryIDs(a, kind), registryIDs(b, kind)
		if left == nil || right == nil {
			report.Missing = append(report.Missing, kind)
			continue
		}
		delta := RegistryDelta{kind, []string{}, []string{}}
		for id := range left {
			if !right[id] {
				delta.Removed = append(delta.Removed, id)
			}
		}
		for id := range right {
			if !left[id] {
				delta.Added = append(delta.Added, id)
			}
		}
		sort.Strings(delta.Added)
		sort.Strings(delta.Removed)
		if len(delta.Added)+len(delta.Removed) > 0 {
			report.Registries = append(report.Registries, delta)
		}
	}
	return report, nil
}

func (s Samples) Compare(ctx context.Context, from, to string) (SampleReport, error) {
	a, err := s.open(ctx, from, true)
	if err != nil {
		return SampleReport{}, err
	}
	defer a.Close()
	b, err := s.open(ctx, to, true)
	if err != nil {
		return SampleReport{}, err
	}
	defer b.Close()
	// Retain recent comparisons and expire only old cached sample archives.
	entries, _ := os.ReadDir(s.Dir)
	for _, entry := range entries {
		sha, ok := strings.CutSuffix(entry.Name(), ".zip")
		if !ok || !sampleSHA.MatchString(sha) || sha == from || sha == to {
			continue
		}
		if info, e := entry.Info(); e == nil && time.Since(info.ModTime()) > 7*24*time.Hour {
			os.Remove(filepath.Join(s.Dir, entry.Name()))
		}
	}
	return sampleReport(ctx, indexSamples(&a.Reader), indexSamples(&b.Reader))
}

func (s Samples) Preview(ctx context.Context, sha, p string) (Preview, error) {
	z, err := s.open(ctx, sha, false)
	if err != nil {
		return Preview{}, err
	}
	defer z.Close()
	f := indexSamples(&z.Reader)[p]
	if f == nil {
		return Preview{}, fmt.Errorf("sample file not found")
	}
	r, err := f.Open()
	if err != nil {
		return Preview{}, err
	}
	defer r.Close()
	data, err := io.ReadAll(io.LimitReader(r, 4<<20))
	if err != nil {
		return Preview{}, err
	}
	return previewBytes(Preview{File: File{Path: p, Kind: classify(p, data), Bytes: int64(f.UncompressedSize64)}}, data)
}

func (s Samples) SaveFile(ctx context.Context, sha, path string, w io.Writer) error {
	z, err := s.open(ctx, sha, false)
	if err != nil {
		return err
	}
	defer z.Close()
	f := indexSamples(&z.Reader)[path]
	if f == nil || f.UncompressedSize64 > uint64(maxFile) {
		return fmt.Errorf("sample unavailable or too large")
	}
	src, err := f.Open()
	if err != nil {
		return err
	}
	defer src.Close()
	_, err = io.Copy(w, src)
	return err
}

func (s Samples) Export(ctx context.Context, from, to, scope string, w io.Writer) error {
	a, err := s.open(ctx, from, false)
	if err != nil {
		return err
	}
	defer a.Close()
	b, err := s.open(ctx, to, false)
	if err != nil {
		return err
	}
	defer b.Close()
	target := indexSamples(&b.Reader)
	changes, err := sampleChanges(ctx, indexSamples(&a.Reader), target)
	if err != nil {
		return err
	}
	out := zip.NewWriter(w)
	for _, c := range changes {
		if c.Status != "added" && c.Status != "changed" || scope != "all" && scope != c.Status {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		f := target[c.Path]
		if f.UncompressedSize64 > uint64(maxFile) {
			return fmt.Errorf("file too large: %s", c.Path)
		}
		dst, err := out.Create(c.Path)
		if err != nil {
			return err
		}
		src, err := f.Open()
		if err != nil {
			return err
		}
		_, err = io.Copy(dst, src)
		src.Close()
		if err != nil {
			return err
		}
	}
	return out.Close()
}
