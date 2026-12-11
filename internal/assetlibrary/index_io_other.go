//go:build !windows

package assetlibrary

import "os"

func openIndex(path string) (*os.File, error) {
	return os.Open(path)
}

func replaceIndex(source, target string) error {
	return os.Rename(source, target)
}
