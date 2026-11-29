package leads

import (
	"context"
	"crypto/subtle"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"regexp"
	"strings"
	"time"
)

const sender = "allensamuel569@gmail.com"

var fit = regexp.MustCompile("(?i)\\b(full[- ]?stack|front[- ]?end|web developer|web designer|squarespace|next[.]js|react developer|typescript developer)\\b")
var hiring = regexp.MustCompile("(?i)we.{1,8}hiring|i.{1,6}hiring|looking (for|to hire)|join our team")
var funded = regexp.MustCompile("(?i)we.{0,24}(raised|closed|secured).{0,70}seed|our.{0,25}seed round")
var contactLine = regexp.MustCompile("(?i)(?:email (?:me|us)|apply (?:at|via|to)|send (?:your |a )?(?:cv|resume|application)|contact (?:our |the )?(?:founder|hiring team))[^@.!?\\n]{0,50}?[ :<(]([a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,})")

func reserve(ctx context.Context, db *pgxpool.Pool, to, source string) (bool, error) {
	ok := false
	err := pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		if _, e := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(3602026)"); e != nil {
			return e
		}
		tag, e := tx.Exec(ctx, "INSERT INTO outreach_mail(recipient,source,day,status) SELECT $1,$2,(now() AT TIME ZONE 'Africa/Lagos')::date,'reserved' WHERE (SELECT count(*) FROM outreach_mail WHERE day=(now() AT TIME ZONE 'Africa/Lagos')::date)<20 ON CONFLICT DO NOTHING", to, source)
		ok = tag.RowsAffected() == 1
		return e
	})
	return ok, err
}
func message(to, role, kind string, pdf []byte) string {
	body := "Hi, I saw your post about " + strings.ToLower(role) + " work. Is the role still open?"
	if kind == "seed" {
		body = "Hi, congratulations on your seed round. Are you adding anyone to help with " + strings.ToLower(role) + " work?"
	}
	text := body + "\r\nI build responsive web applications with React, Next.js and TypeScript. My CV is attached.\r\nAllen Samuel\r\nhttps://www.linkedin.com/in/allensamuelme/"
	b64 := base64.StdEncoding.EncodeToString(pdf)
	var lines strings.Builder
	for len(b64) > 76 {
		lines.WriteString(b64[:76] + "\r\n")
		b64 = b64[76:]
	}
	lines.WriteString(b64)
	return "From: Allen Samuel <" + sender + ">\r\nTo: " + to + "\r\nSubject: " + role + " at your team\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=scout360cv\r\n\r\n--scout360cv\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + text + "\r\n--scout360cv\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=Allen_Samuel_Full_Stack_Developer_ATS_Resume.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n" + lines.String() + "\r\n--scout360cv--\r\n"
}
func Outreach(w http.ResponseWriter, r *http.Request) {
	key := os.Getenv("VERCEL_AUTOMATION_BYPASS_SECRET")
	if r.Method != "POST" || key == "" || subtle.ConstantTimeCompare([]byte(key), []byte(r.Header.Get("x-scout-scheduler"))) != 1 {
		http.Error(w, "Scheduler authorization required", 403)
		return
	}
	ctx := r.Context()
	var posts []post
	type result struct {
		rows []post
		err  error
	}
	ch := make(chan result, 5)
	for _, tag := range []string{"Hiring", "GetFediHired", "WebDevelopment", "Startup"} {
		go func() { rows, e := mastodonTimeline(ctx, tag, true); ch <- result{rows, e} }()
	}
	go func() { rows, e := hn(ctx, "seed round"); ch <- result{rows, e} }()
	healthy := 0
	for range 5 {
		x := <-ch
		if x.err == nil {
			healthy++
			posts = append(posts, x.rows...)
		}
	}
	if healthy == 0 {
		http.Error(w, "Sources unavailable", 503)
		return
	}
	password := strings.ReplaceAll(os.Getenv("GMAIL_APP_PASSWORD"), " ", "")
	sent := 0
	matches := 0
	db, e := database(ctx)
	if e != nil {
		http.Error(w, "Database unavailable", 503)
		return
	}
	var pdf []byte
	if e = db.QueryRow(ctx, "SELECT pdf FROM outreach_cv WHERE sender=$1", sender).Scan(&pdf); e != nil || !strings.HasPrefix(string(pdf), "%PDF-") {
		http.Error(w, "CV unavailable", 503)
		return
	}
	for _, p := range posts {
		age := time.Since(time.UnixMilli(p.Posted))
		if age < 0 {
			continue
		}
		kind := "hiring"
		if funded.MatchString(p.Text) && age < 7*24*time.Hour {
			kind = "seed"
		} else if p.Source != "Mastodon" || age >= 24*time.Hour || !hiring.MatchString(p.Text) {
			continue
		}
		role := fit.FindString(p.Text)
		if role == "" {
			continue
		}
		contacts := contactLine.FindAllStringSubmatch(p.Text, 3)
		for _, m := range contacts {
			to := strings.ToLower(m[1])
			if to == sender || strings.Contains(to, "noreply") {
				continue
			}
			matches++
			if password == "" {
				continue
			}
			if sent >= 20 {
				break
			}
			e := deliver(ctx, db, to, p.URL, password, message(to, role, kind, pdf))
			if errors.Is(e, pgx.ErrNoRows) {
				continue
			}
			if e != nil {
				http.Error(w, "Delivery unavailable. Check outreach log.", 503)
				return
			}
			sent++
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"senderConfigured": password != "", "sourcesAvailable": healthy, "eligibleContacts": matches, "sent": sent})
}
func deliver(ctx context.Context, db *pgxpool.Pool, to, source, password, body string) error {
	conn, e := tls.DialWithDialer(&net.Dialer{Timeout: 8 * time.Second}, "tcp", "smtp.gmail.com:465", &tls.Config{ServerName: "smtp.gmail.com", MinVersion: tls.VersionTLS12})
	if e != nil {
		return e
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(12 * time.Second))
	c, e := smtp.NewClient(conn, "smtp.gmail.com")
	if e != nil {
		return e
	}
	defer c.Close()
	if e = c.Auth(smtp.PlainAuth("", sender, password, "smtp.gmail.com")); e != nil {
		return e
	}
	ok, e := reserve(ctx, db, to, source)
	if e != nil {
		return e
	}
	if !ok {
		return pgx.ErrNoRows
	}
	status := "unconfirmed"
	defer func() {
		q, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		db.Exec(q, "UPDATE outreach_mail SET status=$1 WHERE recipient=$2", status, to)
	}()
	if e = c.Mail(sender); e != nil {
		return e
	}
	if e = c.Rcpt(to); e != nil {
		return e
	}
	w, e := c.Data()
	if e != nil {
		return e
	}
	if _, e = fmt.Fprint(w, body); e != nil {
		return e
	}
	if e = w.Close(); e != nil {
		return e
	}
	status = "sent"
	return nil
}
