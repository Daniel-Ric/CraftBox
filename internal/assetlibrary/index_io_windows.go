package assetlibrary

import (
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

func openIndex(path string) (*os.File, error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, &os.PathError{Op: "open", Path: path, Err: err}
	}
	handle, err := windows.CreateFile(name, windows.GENERIC_READ,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, &os.PathError{Op: "open", Path: path, Err: err}
	}
	// Readers keep their original index while another CraftBox window replaces it.
	return os.NewFile(uintptr(handle), path), nil
}

func replaceIndex(source, target string) error {
	// MoveFileEx cannot replace an open destination even if its readers allow deletion.
	// Try the ordinary rename first for file systems without POSIX rename support.
	err := os.Rename(source, target)
	if !errors.Is(err, windows.ERROR_ACCESS_DENIED) && !errors.Is(err, windows.ERROR_SHARING_VIOLATION) {
		return err
	}
	if err := replaceOpenIndex(source, target); err != nil {
		return &os.LinkError{Op: "rename", Old: source, New: target, Err: err}
	}
	return nil
}

func replaceOpenIndex(source, target string) error {
	absolute, err := filepath.Abs(target)
	if err != nil {
		return err
	}
	destination, err := windows.UTF16FromString(absolute)
	if err != nil {
		return err
	}
	path, err := windows.UTF16PtrFromString(source)
	if err != nil {
		return err
	}
	handle, err := windows.CreateFile(path, windows.DELETE,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(handle)
	type renameInfo struct {
		flags      uint32
		root       windows.Handle
		nameLength uint32
		name       uint16
	}
	var layout renameInfo
	offset := int(unsafe.Offsetof(layout.name))
	buffer := make([]byte, offset+len(destination)*2)
	info := (*renameInfo)(unsafe.Pointer(&buffer[0]))
	info.flags = windows.FILE_RENAME_REPLACE_IF_EXISTS | windows.FILE_RENAME_POSIX_SEMANTICS
	info.nameLength = uint32((len(destination) - 1) * 2)
	copy(unsafe.Slice(&info.name, len(destination)), destination)
	return windows.SetFileInformationByHandle(handle, windows.FileRenameInfoEx, &buffer[0], uint32(len(buffer)))
}
