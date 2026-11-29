package leads

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var pool *pgxpool.Pool
var poolMu sync.Mutex

func database(ctx context.Context) (*pgxpool.Pool, error) {
	poolMu.Lock()
	defer poolMu.Unlock()
	if pool != nil {
		return pool, nil
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 3
	cfg.MinConns = 0
	cfg.MaxConnIdleTime = time.Minute
	// Simple protocol works through Supabase's transaction pooler (no server-side prepared statements).
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	pool, err = pgxpool.NewWithConfig(ctx, cfg)
	return pool, err
}

type report struct {
	Source    string `json:"source"`
	Status    string `json:"status"`
	Inspected int    `json:"inspected"`
}
type item struct {
	ID  string `json:"id"`
	Doc *post  `json:"doc"`
}

func collectSource(ctx context.Context, db *pgxpool.Pool, source string) (r report) {
	r.Source = source
	r.Status = "unavailable"
	started := time.Now().UnixMilli()
	var cursor int64
	err := db.QueryRow(ctx, "INSERT INTO lead_sources(source,started) VALUES($1,$2) ON CONFLICT(source) DO UPDATE SET started=EXCLUDED.started WHERE lead_sources.started<$3 OR (lead_sources.checked>=lead_sources.started AND lead_sources.checked<$4) RETURNING cursor_us", source, started, started-90000, started-50000).Scan(&cursor)
	if err == pgx.ErrNoRows {
		r.Status = "recent"
		return
	}
	if err != nil {
		log.Print("Lead source claim failed: ", source)
		return
	}
	var out batch
	if source == "Bluesky" {
		out, err = replay(ctx, cursor)
	} else {
		out, err = timelines(ctx, source)
	}
	if err == nil {
		entries := make([]item, 0, len(out.posts)+len(out.refs))
		for i := range out.posts {
			entries = append(entries, item{out.posts[i].ID, &out.posts[i]})
		}
		for _, ref := range out.refs {
			entries = append(entries, item{ref, nil})
		}
		docs, _ := json.Marshal(entries)
		err = pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
			tag, err := tx.Exec(ctx, "UPDATE lead_sources SET checked=$1,cursor_us=GREATEST(cursor_us,$2),status=$3,inspected=$4 WHERE source=$5 AND started=$6", time.Now().UnixMilli(), out.cursor, out.status, out.inspected, source, started)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return fmt.Errorf("lease expired")
			}
			_, err = tx.Exec(ctx, "INSERT INTO lead_inbox(id,doc,queued) SELECT r.id,r.doc,$2 FROM jsonb_to_recordset($1::jsonb) AS r(id text,doc jsonb) WHERE NOT EXISTS (SELECT 1 FROM lead_reviews v WHERE v.id=r.id AND (v.reviewed_by_ai OR v.checked>$3)) ON CONFLICT(id) DO NOTHING", string(docs), started, started-86400000)
			return err
		})
	}
	if err != nil {
		log.Printf("Public scan failed for %s (%T)", source, err)
		_, _ = db.Exec(ctx, "UPDATE lead_sources SET checked=$1,status='unavailable' WHERE source=$2 AND started=$3", time.Now().UnixMilli(), source, started)
		return
	}
	r.Status = out.status
	r.Inspected = out.inspected
	return
}
func Collect(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "POST" {
		w.Header().Set("Allow", "POST")
		http.Error(w, "POST required", 405)
		return
	}
	if !Authorized(r) {
		http.Error(w, "Unauthorized", 401)
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, err := url.Parse(origin)
		if err != nil || u.Host != r.Host {
			http.Error(w, "Origin rejected", 403)
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 48*time.Second)
	defer cancel()
	db, err := database(ctx)
	if err != nil {
		http.Error(w, "Database unavailable", 503)
		return
	}
	sources := []string{"Bluesky", "Hacker News", "Mastodon"}
	reports := make([]report, len(sources))
	var wg sync.WaitGroup
	for i, source := range sources {
		wg.Add(1)
		go func() { defer wg.Done(); reports[i] = collectSource(ctx, db, source) }()
	}
	wg.Wait()
	_ = json.NewEncoder(w).Encode(map[string]any{"engine": "go", "reports": reports})
}
