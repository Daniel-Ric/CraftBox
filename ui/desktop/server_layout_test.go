package desktop

import (
	"encoding/json"
	"testing"
)

func TestServerDirectoryMergesOnlyPublicCardsByExperienceID(t *testing.T) {
	const id = "36943f1b-5a71-494a-a812-44b5dc33e27a"
	const raw = `{"result":{"layoutStructure":{"body":{"fabs":[
 {"experience":{"experienceId":"36943f1b-5a71-494a-a812-44b5dc33e27a","title":{"value":"Example"},"linksTo":{"type":"layout","id":"details"}}},
 {"title":{"value":"Season"},"pageableTiles":{"tiles":[
 {"mode":"Private","experienceId":"25b77a18-33d3-43c5-96ea-71afb7c40a0e"},
 {"experienceId":"36943F1B-5A71-494A-A812-44B5DC33E27A","creatorName":"Studio"}]}},
 {"variant":"grid","title":{"value":"All servers"},"pagedExperiences":{"experiences":[
 {"experienceId":"36943f1b-5a71-494a-a812-44b5dc33e27a","listing":{"motd":{"value":"Winter"},"displayImage":{"half":{"url":"https://unrelated.example/test"},"full":{"url":"https://cdn.gatherings.franchise.minecraft-services.net/public/a/images/winter.png"}}}}]}}
 ]}}}}`
	var d layoutDocument
	if err := json.Unmarshal([]byte(raw), &d); err != nil {
		t.Fatal(err)
	}
	cards := d.cards()
	c := cards[id]
	if len(cards) != 1 || !c.Spotlight || c.Name != "Example" || c.Creator != "Studio" || c.Motd != "Winter" || c.Layout != "details" || c.Image != "/server-art/public/a/images/winter.png" {
		t.Fatalf("unexpected directory: %+v", cards)
	}
}

func TestRejectMismatchedServerPage(t *testing.T) {
	a := &App{}
	if _, err := a.GetServerPage("36943f1b-5a71-494a-a812-44b5dc33e27a", "mcd_experiencepdp_25b77a18-33d3-43c5-96ea-71afb7c40a0e_abc"); err == nil {
		t.Fatal("mismatched detail page accepted")
	}
}
