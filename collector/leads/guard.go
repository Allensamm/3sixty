package leads

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"
)

// Authorized admits scheduled jobs that present CRON_SECRET and signed-in
// 3sixty admins (ADMIN_EMAILS). The private desk endpoints are not public.
func Authorized(r *http.Request) bool {
	if secret := os.Getenv("CRON_SECRET"); len(secret) >= 16 {
		given := []byte(r.Header.Get("Authorization"))
		if subtle.ConstantTimeCompare(given, []byte("Bearer "+secret)) == 1 {
			return true
		}
	}
	cookie, err := r.Cookie("hq_session")
	if err != nil || cookie.Value == "" || len(cookie.Value) > 100 {
		return false
	}
	admins := map[string]bool{}
	for _, e := range strings.Split(os.Getenv("ADMIN_EMAILS"), ",") {
		if e = strings.ToLower(strings.TrimSpace(e)); e != "" {
			admins[e] = true
		}
	}
	if len(admins) == 0 {
		return false
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	db, err := database(ctx)
	if err != nil {
		return false
	}
	sum := sha256.Sum256([]byte(cookie.Value))
	var email string
	err = db.QueryRow(ctx, `SELECT u.email FROM hq_sessions s JOIN hq_users u ON u.id=s.user_id
		WHERE s.token_hash=$1 AND s.expires>$2`, hex.EncodeToString(sum[:]), time.Now().UnixMilli()).Scan(&email)
	return err == nil && admins[strings.ToLower(email)]
}
