package leads

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"golang.org/x/net/html"
)

type post struct {
	ID     string `json:"id"`
	Source string `json:"source"`
	Author string `json:"author"`
	URL    string `json:"url"`
	Posted int64  `json:"posted"`
	Text   string `json:"text"`
}
type batch struct {
	posts     []post
	refs      []string
	inspected int
	cursor    int64
	status    string
}

const retention = 14 * 24 * time.Hour

var client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
var webTerms = regexp.MustCompile("(?i)website|web site|web.?design|web.?develop|squarespace|webseite|webentwickl|shopify|webflow|wordpress|full.?stack|landing page|checkout|online (store|shop)|site redesign|web app|e.?commerce|my site|our site")
var requestTerms = regexp.MustCompile("(?i)need|hire|hiring|ISO |help|looking for|recommend|struggl|seeking|anyone|anybody|want|broken|crash|not working|suche|brauch|wer kann")
var launchTerms = regexp.MustCompile(`(?i)\b(i|we|our|my|ich|wir)\b.{0,70}\b(starting|launching|opening|started|launched|opened|founding|building|gründe|eröffne)|\b(starting|launching|opening|setting up) (my|our)\b|opening day|launch day|new venture`)
var namedLaunch = regexp.MustCompile(`(?i)\b(i|we)(’ve|'ve| have)? (just |recently |finally )(launched|opened|founded)\b`)
var businessTerms = regexp.MustCompile("(?i)business|company|start.?up|studio|bakery|shop|store|practice|agency|consultancy|restaurant|brand|caf[eé]|boutique|nonprofit|service|clinic|salon|label|firm|unternehmen|laden|praxis|geschäft|venture")

func shortlist(text string) bool {
	return (webTerms.MatchString(text) && requestTerms.MatchString(text)) || (launchTerms.MatchString(text) && businessTerms.MatchString(text)) || namedLaunch.MatchString(text)
}
func readJSON(ctx context.Context, address string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", address, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "3sixty lead scout/1.0 (+https://github.com/Allensamm/3sixty)")
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(dst)
}
func plain(s string) string {
	tokenizer := html.NewTokenizer(strings.NewReader(s))
	var b strings.Builder
	for tokenizer.Next() != html.ErrorToken {
		token := tokenizer.Token()
		switch token.Type {
		case html.TextToken:
			b.WriteString(token.Data)
		case html.StartTagToken, html.EndTagToken, html.SelfClosingTagToken:
			b.WriteByte(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}
func clipped(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
func hn(ctx context.Context, q string) ([]post, error) {
	params := url.Values{"query": {q}, "hitsPerPage": {"50"}, "attributesToRetrieve": {"objectID,created_at_i,author,title,comment_text,story_text"}, "attributesToHighlight": {""}, "numericFilters": {"created_at_i>" + strconv.FormatInt(time.Now().Add(-retention).Unix(), 10)}}
	var data struct {
		Hits []struct {
			ID            string `json:"objectID"`
			Posted        int64  `json:"created_at_i"`
			Author, Title string
			Story         string `json:"story_text"`
			Comment       string `json:"comment_text"`
		}
	}
	if err := readJSON(ctx, "https://hn.algolia.com/api/v1/search_by_date?"+params.Encode(), &data); err != nil {
		return nil, err
	}
	var posts []post
	for _, h := range data.Hits {
		if _, err := strconv.ParseUint(h.ID, 10, 64); err != nil || h.Author == "" {
			continue
		}
		text := strings.TrimSpace(h.Title + "\n" + plain(h.Story+h.Comment))
		posts = append(posts, post{"hn:" + h.ID, "Hacker News", h.Author, "https://news.ycombinator.com/item?id=" + h.ID, h.Posted * 1000, clipped(text, 2400)})
	}
	return posts, nil
}
func mastodon(ctx context.Context, tag string) ([]post, error) {
	return mastodonTimeline(ctx, tag, false)
}
func mastodonTimeline(ctx context.Context, tag string, lowEngagement bool) ([]post, error) {
	var rows []struct {
		Likes                        *int `json:"favourites_count"`
		ID, Visibility, Content, URL string
		Sensitive                    bool
		CW                           string `json:"spoiler_text"`
		Reblog                       *json.RawMessage
		Created                      time.Time `json:"created_at"`
		Account                      struct {
			Acct string
			Bot  bool
		}
	}
	if err := readJSON(ctx, "https://mastodon.social/api/v1/timelines/tag/"+tag+"?limit=40", &rows); err != nil {
		return nil, err
	}
	var posts []post
	for _, s := range rows {
		if (lowEngagement && (s.Likes == nil || *s.Likes >= 100)) || s.Visibility != "public" || s.Sensitive || s.CW != "" || s.Reblog != nil || s.Account.Bot || s.Account.Acct == "" || !strings.HasPrefix(s.URL, "https://") {
			continue
		}
		posts = append(posts, post{"mastodon:" + s.ID, "Mastodon", "@" + s.Account.Acct, s.URL, s.Created.UnixMilli(), clipped(plain(s.Content), 2400)})
	}
	return posts, nil
}
func timelines(ctx context.Context, source string) (batch, error) {
	queries := []string{"website", "Squarespace", "web designer", "landing page", "starting a business", "opening my", "launching my", "looking for a web designer", "website redesign", "building a business", "my first business"}
	lookup := hn
	if source == "Mastodon" {
		queries = []string{"SmallBusiness", "NewBusiness", "Startup", "Squarespace", "WebDesign", "BuildInPublic", "Webentwicklung"}
		lookup = mastodon
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	unique := map[string]post{}
	success := 0
	for _, q := range queries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			rows, err := lookup(ctx, q)
			if err != nil {
				return
			}
			mu.Lock()
			defer mu.Unlock()
			success++
			for _, p := range rows {
				unique[p.ID] = p
			}
		}()
	}
	wg.Wait()
	if success == 0 {
		return batch{}, fmt.Errorf("public queries unavailable")
	}
	out := batch{inspected: len(unique), status: "ok"}
	if success != len(queries) {
		out.status = "partial"
	}
	for _, p := range unique {
		if p.Posted >= time.Now().Add(-retention).UnixMilli() && shortlist(p.Text) {
			out.posts = append(out.posts, p)
		}
	}
	return out, nil
}

var validAT = regexp.MustCompile("^at://did:(plc:[a-z2-7]{24}|web:[A-Za-z0-9.:%-]{1,200})/app[.]bsky[.]feed[.]post/[a-zA-Z0-9._~-]{1,100}$")

func replay(ctx context.Context, last int64) (batch, error) {
	now := time.Now()
	if last == 0 {
		last = now.Add(-15 * time.Minute).UnixMicro()
	}
	start := max(last-2000000, now.Add(-48*time.Hour).UnixMicro())
	ctx, cancel := context.WithTimeout(ctx, 32*time.Second)
	defer cancel()
	address := "wss://jetstream1.us-east.bsky.network/subscribe?wantedCollections=app.bsky.feed.post&cursor=" + strconv.FormatInt(start, 10)
	ws, _, err := websocket.Dial(ctx, address, nil)
	if err != nil {
		return batch{}, err
	}
	defer ws.CloseNow()
	ws.SetReadLimit(1 << 20)
	out := batch{status: "catching up", cursor: start}
	unique := map[string]bool{}
	for {
		_, data, err := ws.Read(ctx)
		if err != nil {
			if out.inspected == 0 {
				return batch{}, err
			}
			break
		}
		var event struct {
			Time   int64 `json:"time_us"`
			DID    string
			Commit struct {
				Operation, Rkey string
				Record          struct{ Text string }
			}
		}
		if json.Unmarshal(data, &event) != nil || event.Time <= 0 {
			continue
		}
		out.inspected++
		out.cursor = max(out.cursor, event.Time)
		if event.Commit.Operation == "create" && shortlist(event.Commit.Record.Text) {
			uri := "at://" + event.DID + "/app.bsky.feed.post/" + event.Commit.Rkey
			if validAT.MatchString(uri) && !unique[uri] {
				unique[uri] = true
				out.refs = append(out.refs, uri)
			}
		}
		if event.Time >= now.Add(-2*time.Second).UnixMicro() {
			out.status = "ok"
			break
		}
		if len(out.refs) >= 350 {
			break
		}
	}
	return out, nil
}
