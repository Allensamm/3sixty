package leads

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"
)

const sender = "allensamuel569@gmail.com"

var fit = regexp.MustCompile("(?i)\\b(full[- ]?stack|front[- ]?end|web developer|web designer|Squarespace|Next[.]js|React developer|TypeScript developer)\\b")
var hiring = regexp.MustCompile("(?i)we.{1,8}hiring|i.{1,6}hiring|looking (for|to hire)|join our team")
var funded = regexp.MustCompile("(?i)seed (round|funding|investment)|pre[- ]seed|raises? .{0,40}seed|raised .{0,40}seed")
var email = regexp.MustCompile("(?i)(?:email (?:me|us)|apply (?:at|via|to)|send (?:your |a )?(?:cv|resume|application)|contact (?:our |the )?(?:founder|hiring team))[^@.!?\\n]{0,50}?[ :<(]([a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,})")

type startup struct {
	Title, Detail, Source, URL, Kind, Contact, Role string
	Posted                                          int64
}

func fundingNews(ctx context.Context) ([]post, error) {
	req, e := http.NewRequestWithContext(ctx, "GET", "https://techcrunch.com/tag/seed-funding/feed/", nil)
	if e != nil {
		return nil, e
	}
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("funding feed HTTP %d", res.StatusCode)
	}
	var feed struct {
		Items []struct {
			Title       string `xml:"title"`
			Link        string `xml:"link"`
			Description string `xml:"description"`
			PubDate     string `xml:"pubDate"`
		} `xml:"channel>item"`
	}
	if e = xml.NewDecoder(io.LimitReader(res.Body, 3<<20)).Decode(&feed); e != nil {
		return nil, e
	}
	var rows []post
	for _, x := range feed.Items {
		date, e := time.Parse(time.RFC1123Z, x.PubDate)
		if e != nil || !strings.HasPrefix(x.Link, "https://techcrunch.com/") {
			continue
		}
		rows = append(rows, post{x.Link, "TechCrunch", "", x.Link, date.UnixMilli(), x.Title + "\n" + plain(x.Description)})
	}
	return rows, nil
}
func Outreach(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "GET" {
		http.Error(w, "Use Search", 405)
		return
	}
	if r.URL.Query().Get("cv") == "1" {
		db, e := database(r.Context())
		if e != nil {
			http.Error(w, "CV unavailable", 503)
			return
		}
		var pdf []byte
		if e = db.QueryRow(r.Context(), "SELECT pdf FROM outreach_cv WHERE sender=$1", sender).Scan(&pdf); e != nil {
			http.Error(w, "CV unavailable", 503)
			return
		}
		w.Header().Set("Content-Type", "application/pdf")
		w.Header().Set("Content-Disposition", "attachment; filename=Allen_Samuel_Full_Stack_Developer_ATS_Resume.pdf")
		w.Write(pdf)
		return
	}
	type result struct {
		rows []post
		err  error
	}
	ch := make(chan result, 8)
	go func() { rows, e := fundingNews(r.Context()); ch <- result{rows, e} }()
	for _, q := range []string{"seed round", "seed funding", "pre-seed"} {
		go func() { rows, e := hn(r.Context(), q); ch <- result{rows, e} }()
	}
	for _, tag := range []string{"Hiring", "GetFediHired", "Startup", "SeedFunding"} {
		go func() { rows, e := mastodonTimeline(r.Context(), tag, true); ch <- result{rows, e} }()
	}
	seen := map[string]bool{}
	items := []startup{}
	healthy := 0
	for range 8 {
		x := <-ch
		if x.err != nil {
			continue
		}
		healthy++
		for _, p := range x.rows {
			age := time.Since(time.UnixMilli(p.Posted))
			if seen[p.ID] || age < 0 {
				continue
			}
			role := fit.FindString(p.Text)
			kind := "Hiring"
			if (p.Source == "TechCrunch" || funded.MatchString(p.Text)) && age < 14*24*time.Hour {
				kind = "Funding mention"
			} else if p.Source != "Mastodon" || age >= 24*time.Hour || role == "" || !hiring.MatchString(p.Text) {
				continue
			}
			seen[p.ID] = true
			title := clipped(strings.SplitN(p.Text, "\n", 2)[0], 140)
			contact := ""
			if m := email.FindStringSubmatch(p.Text); len(m) > 1 {
				contact = m[1]
			}
			items = append(items, startup{title, p.Text, p.Source, p.URL, kind, contact, role, p.Posted})
		}
	}
	if healthy == 0 {
		http.Error(w, "Search sources unavailable", 503)
		return
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Posted > items[j].Posted })
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(items)
}
