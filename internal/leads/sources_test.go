package leads

import "testing"

func TestPublicPostParsing(t *testing.T) {
	if got := plain("<p>I need a <strong>Squarespace</strong> site for A &amp; B.</p>"); got != "I need a Squarespace site for A & B." {
		t.Fatalf("Lost text from public post: %q", got)
	}
	for _, text := range []string{"Can anyone recommend a full-stack developer?", "We're opening our first bakery next month.", "Ich suche einen Webdesigner."} {
		if !shortlist(text) {
			t.Errorf("Dropped lead before analysis: %q", text)
		}
	}
	if shortlist("We went to the museum today.") {
		t.Error("Unrelated post shortlisted")
	}
}
