package leads

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const sender = "allensamuel569@gmail.com"

var email = regexp.MustCompile("(?i)(?:email (?:me|us)|apply (?:at|via|to)|send (?:your |a )?(?:cv|resume|application)|contact (?:our |the )?(?:founder|hiring team))[^@.!?\\n]{0,50}?[ :<(]([a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,})")

type startup struct {
	Title, Detail, Source, URL, Kind, Contact, Role string
	Posted                                          int64
}

var updateTitle = regexp.MustCompile(`(?i)\b(relaunch|redesign|new feature|version [2-9]|v[2-9]\b|[2-9]\.0\b)`)

func directory(ctx context.Context, source, address, host string) ([]startup, error) {
	req, e := http.NewRequestWithContext(ctx, "GET", address, nil)
	if e != nil {
		return nil, e
	}
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("directory HTTP %d", res.StatusCode)
	}
	var feed struct {
		Entries []struct {
			Title     string    `xml:"title"`
			Published time.Time `xml:"published"`
			Content   string    `xml:"content"`
			Links     []struct {
				Rel  string `xml:"rel,attr"`
				Href string `xml:"href,attr"`
			} `xml:"link"`
		} `xml:"entry"`
	}
	if e = xml.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&feed); e != nil {
		return nil, e
	}
	var rows []startup
	for _, x := range feed.Entries {
		for _, link := range x.Links {
			u, e := url.Parse(link.Href)
			if e != nil || link.Rel != "alternate" || u.Scheme != "https" || u.Hostname() != host {
				continue
			}
			name := strings.TrimSpace(x.Title)
			if source == "BetaList" {
				name = strings.SplitN(name, " — ", 2)[0]
			}
			if name == "" || updateTitle.MatchString(name) {
				continue
			}
			kind := "Startup listing"
			if source == "Product Hunt" {
				kind = "Product launch"
			}
			rows = append(rows, startup{Title: name, Detail: clipped(plain(x.Content), 1800), URL: u.String(), Source: source, Kind: kind, Posted: x.Published.UnixMilli()})
			break
		}
	}
	return rows, nil
}
func launchHN(ctx context.Context) ([]startup, error) {
	var d struct {
		Hits []struct {
			ID     string `json:"objectID"`
			Title  string
			Story  string `json:"story_text"`
			Posted int64  `json:"created_at_i"`
		}
	}
	e := readJSON(ctx, "https://hn.algolia.com/api/v1/search_by_date?tags=story&query=Launch%20HN&hitsPerPage=100", &d)
	if e != nil {
		return nil, e
	}
	var rows []startup
	for _, h := range d.Hits {
		if !strings.HasPrefix(h.Title, "Launch HN: ") {
			continue
		}
		if _, e := strconv.ParseUint(h.ID, 10, 64); e != nil {
			continue
		}
		name := strings.TrimPrefix(h.Title, "Launch HN: ")
		name = regexpHN.Split(name, 2)[0]
		rows = append(rows, startup{Title: name, Source: "Hacker News", Kind: "Founder launch", Detail: h.Title + "\n" + clipped(plain(h.Story), 1500), URL: "https://news.ycombinator.com/item?id=" + h.ID, Posted: h.Posted * 1000})
	}
	return rows, nil
}

var regexpHN = regexp.MustCompile(` (?:\(YC |[-–—] )`)

func Outreach(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "GET" {
		http.Error(w, "Use Search", 405)
		return
	}
	if !Authorized(r) {
		http.Error(w, "Unauthorized", 401)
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
	hours := 24
	if r.URL.Query().Get("days") == "7" {
		hours = 168
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	type result struct {
		rows []startup
		err  error
	}
	ch := make(chan result, 3)
	go func() {
		rows, e := directory(ctx, "BetaList", "https://betalist.com/startups/feed_original", "betalist.com")
		ch <- result{rows, e}
	}()
	go func() {
		rows, e := directory(ctx, "Product Hunt", "https://www.producthunt.com/feed", "www.producthunt.com")
		ch <- result{rows, e}
	}()
	go func() { rows, e := launchHN(ctx); ch <- result{rows, e} }()
	healthy := 0
	items := []startup{}
	for range 3 {
		x := <-ch
		if x.err != nil {
			continue
		}
		healthy++
		for _, entry := range x.rows {
			age := time.Since(time.UnixMilli(entry.Posted))
			if age >= 0 && age < time.Duration(hours)*time.Hour {
				if m := email.FindStringSubmatch(entry.Detail); len(m) > 1 {
					entry.Contact = m[1]
				}
				items = append(items, entry)
			}
		}
	}
	if healthy == 0 {
		http.Error(w, "Search sources unavailable", 503)
		return
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Posted > items[j].Posted })
	w.Header().Set("Content-Type", "application/json")
	unique := items[:0]
	seen := map[string]bool{}
	for _, x := range items {
		k := strings.ToLower(strings.TrimSpace(x.Title))
		if !seen[k] {
			unique = append(unique, x)
			seen[k] = true
		}
	}
	w.Header().Set("X-Directory-Sources", strconv.Itoa(healthy))
	json.NewEncoder(w).Encode(unique)
}
