package resourcepacks

import (
	"testing"

	"github.com/google/uuid"
)

func TestBuiltInPackVersion(t *testing.T) {
	r := &ResourcePackHandler{}
	id := uuid.MustParse("44244b83-63dd-44f1-8371-f3afdec4807f")
	if !r.hasPack(id, "0.0.1") || r.hasPack(id, "0.0.2") {
		t.Fatal("only the built-in version should be exempt")
	}
}
